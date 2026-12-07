import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const workspace = uuid(1);
const course = uuid(2);
const guide = uuid(3);
const documentBucket = "course-document-images";
const guideBucket = "guide-page-images";
const storageOrigin = "https://project.supabase.co";
const guideOrigin = "https://site.example";
const publicUrl = (path: string) => `${storageOrigin}/storage/v1/object/public/${documentBucket}/${path}`;
const blocks = (...urls: string[]) => JSON.stringify(urls.map((url, index) => ({
  id: uuid(100 + index), type: "rich_text", content: {
    type: "doc", content: [{ type: "image", attrs: { src: url } }],
  },
})));

test("편집기 저장·재첨부·원본 삭제가 다른 문서와 발행본의 참조를 보존한다", async t => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema storage;
      create table storage.objects(bucket_id text not null, name text not null, primary key(bucket_id, name));
      create table workspace_guide_pages(id uuid primary key, workspace_id uuid not null, content jsonb);
      create table course_documents(id uuid primary key, workspace_id uuid not null, content jsonb, deleted_at timestamptz);
      create table instructor_contract_templates(id uuid primary key, workspace_id uuid not null, template jsonb);
      create table instructor_contracts(id uuid primary key, workspace_id uuid not null, rendered_content jsonb);
      create table course_post_sales_pages(course_id uuid primary key, workspace_id uuid not null, draft jsonb, published jsonb);
      create table course_replay_guides(course_id uuid primary key, workspace_id uuid not null, draft jsonb, published jsonb);
      create table course_replay_guide_templates(id uuid primary key, workspace_id uuid not null, draft jsonb);
    `);
    const guidePhoto = `${workspace}/${guide}/${uuid(4)}.webp`;
    const guidePath = `/api/guide-pages/${guide}/images/${uuid(4)}`;
    const docPhoto = `${workspace}/${course}/1730000000000-0123456789abcdef.png`;
    const contractPhoto = `${workspace}/contracts/1730000000000-0123456789abcdef.jpg`;
    const replayPhoto = `${workspace}/${course}/replay-guide/${uuid(5)}.webp`;
    const salesPhoto = `${workspace}/${course}/post-sales/${uuid(6)}.webp`;
    const orphan = `${workspace}/${course}/1730000000010-0123456789abcdef.webp`;
    await db.query("insert into storage.objects values ($1,$2)", [guideBucket, guidePhoto]);
    for (const path of [docPhoto, contractPhoto, replayPhoto, salesPhoto, orphan]) {
      await db.query("insert into storage.objects values ($1,$2)", [documentBucket, path]);
    }
    await db.query("insert into workspace_guide_pages values ($1,$2,$3)",
      [guide, workspace, blocks(`${guideOrigin}${guidePath}?v=1`, guidePath)]);
    const docId = uuid(7);
    await db.query("insert into course_documents(id, workspace_id, content) values ($1,$2,$3)", [docId, workspace, blocks(publicUrl(docPhoto))]);
    const contractBlocks = blocks(publicUrl(contractPhoto));
    await db.query("insert into instructor_contract_templates values ($1,$2,$3)",
      [uuid(8), workspace, JSON.stringify({ content: JSON.parse(contractBlocks) })]);
    await db.query("insert into instructor_contracts values ($1,$2,$3)", [uuid(9), workspace, contractBlocks]);
    const replay = JSON.stringify({ sections: [{ id: "faq", questions: [{ id: "faq-1", images: [publicUrl(replayPhoto)] }] }] });
    await db.query("insert into course_replay_guides values ($1,$2,$3,$3)", [course, workspace, replay]);
    await db.query("insert into course_replay_guide_templates values ($1,$2,$3)", [uuid(10), workspace, replay]);
    const sales = JSON.stringify({ giftImageUrl: publicUrl(salesPhoto) });
    await db.query("insert into course_post_sales_pages values ($1,$2,$3,$3)", [course, workspace, sales]);

    const migrations = await readdir("supabase/migrations");
    const file = migrations.find(name => name.endsWith("_editor_image_lifecycle.sql"));
    assert.ok(file);
    await db.query("select set_config('editor_images.storage_origin', $1, false), set_config('editor_images.guide_origin', $2, false)",
      [storageOrigin, guideOrigin]);
    await db.exec(await readFile(`supabase/migrations/${file}`, "utf8"));
    const shareCardMigration = migrations.find(name => name.endsWith("_guide_share_card.sql"));
    assert.ok(shareCardMigration);
    await db.exec(await readFile(`supabase/migrations/${shareCardMigration}`, "utf8"));
    async function claim() {
      const result = await db.query<{ object_path: string }>(
        "select object_path from public.claim_editor_image_cleanup(100) order by object_path");
      return result.rows.map(row => row.object_path);
    }
    const matureCandidates = () => db.exec("update public.editor_image_files set cleanup_at = now() - interval '1 minute' where cleanup_at is not null and not deleting");
    const finish = (path: string) => db.query("update public.editor_image_files set cleanup_at = null where object_path = $1 and deleting", [path]);
    const editGuide = (content: string) => db.query("update workspace_guide_pages set content = $2 where id=$1", [guide, content]);
    const editDoc = (content: string) => db.query("update course_documents set content = $2 where id=$1", [docId, content]);

    await t.test("공유 대표 이미지만 남아도 참조를 유지하고 교체하면 해제한다", async () => {
      await db.query("update workspace_guide_pages set share_image_path=$2, content='[]' where id=$1", [guide, guidePath]);
      const refs = () => db.query("select asset_key from editor_images_internal.refs where source_table='workspace_guide_pages' and source_id=$1", [guide]);
      assert.equal((await refs()).rows.length, 1);
      await assert.rejects(db.query("update workspace_guide_pages set share_image_path=$2 where id=$1", [guide, guidePath.replace(guide, course)]));
      await db.query("update workspace_guide_pages set share_image_path=null where id=$1", [guide]);
      assert.equal((await refs()).rows.length, 0);
      await editGuide(blocks(guidePath));
    });

    await t.test("기존 객체는 최초 설치만으로 삭제하지 않는다", async () => {
      await matureCandidates();
      assert.deepEqual(await claim(), []);
      for (const role of ["anon", "authenticated", "service_role"]) {
        const result = await db.query<{ allowed: boolean }>(
          "select has_function_privilege($1, 'public.claim_editor_image_cleanup(integer)', 'execute') as allowed", [role]);
        assert.equal(result.rows[0].allowed, role === "service_role");
      }
    });
    await t.test("같은 경로의 외부 이미지나 설명문이 실제 첨부의 삭제를 요청하거나 막지 않는다", async () => {
      const unrelatedId = uuid(12);
      const externalReferences = [
        ...JSON.parse(blocks(
          publicUrl(orphan).replace(storageOrigin, "https://elsewhere.example"),
          publicUrl(docPhoto).replace(storageOrigin, "https://elsewhere.example"),
          `https://elsewhere.example${guidePath}`,
        )),
        { id: uuid(110), type: "rich_text", content: { type: "doc", content: [
          { type: "paragraph", content: [{ type: "text", text: `참고 경로는 ${publicUrl(orphan)} 및 ${publicUrl(docPhoto)}입니다.` }] },
          { type: "paragraph", content: [{ type: "text", text: `예시 주소: ${guidePath}` }] },
        ] } },
      ];
      const insert = () => db.query("insert into course_documents(id, workspace_id, content) values ($1,$2,$3)",
        [unrelatedId, workspace, JSON.stringify(externalReferences)]);
      await insert();
      await db.query("delete from course_documents where id=$1", [unrelatedId]);
      await matureCandidates();
      assert.deepEqual(await claim(), []);
      // Keep the lookalikes while the real photo references are removed below.
      await insert();
    });
    await t.test("같은 안내 사진의 캐시 쿼리, 상대 주소, 중복 삽입은 마지막 참조가 사라져야 정리한다", async () => {
      await editGuide(blocks(`${guideOrigin}${guidePath}?v=2#photo`));
      await matureCandidates();
      assert.deepEqual(await claim(), []);
      await editDoc(blocks(publicUrl(docPhoto), guidePath));
      await editGuide(blocks());
      await matureCandidates();
      assert.deepEqual(await claim(), []);
      await editDoc(blocks(publicUrl(docPhoto)));
      await matureCandidates();
      assert.deepEqual(await claim(), [guidePhoto]);
      assert.deepEqual(await claim(), []);
      await db.query("update public.editor_image_files set cleanup_at = now() - interval '1 minute' where object_path=$1", [guidePhoto]);
      assert.deepEqual(await claim(), [guidePhoto]);
      await finish(guidePhoto);
    });
    await t.test("삭제 대기 중 다시 첨부하면 취소하고 삭제를 시작한 객체는 되살리지 않는다", async () => {
      const external = "https://example.com/external-image.jpg";
      await editDoc(blocks(external));
      await editDoc(blocks(publicUrl(docPhoto), external));
      await matureCandidates();
      assert.deepEqual(await claim(), []);
      await db.query("delete from course_documents where id=$1", [docId]);
      await matureCandidates();
      assert.deepEqual(await claim(), [docPhoto]);
      await finish(docPhoto);
      await assert.rejects(db.query("insert into course_documents(id, workspace_id, content) values ($1,$2,$3)",
        [docId, workspace, blocks(publicUrl(docPhoto))]), /삭제된 첨부 이미지/);
      assert.deepEqual(await claim(), []);
    });
    await t.test("템플릿에서 지워도 발행 계약서와 다른 강의의 다시보기 템플릿 또는 발행본에서 사용하는 동안 유지한다", async () => {
      await db.exec("delete from instructor_contract_templates; update course_replay_guides set draft='{}'; update course_post_sales_pages set draft='{}'");
      await matureCandidates();
      assert.deepEqual(await claim(), []);
      await db.exec("delete from instructor_contracts; update course_replay_guides set published = null; update course_post_sales_pages set published=null");
      await matureCandidates();
      assert.deepEqual(await claim(), [contractPhoto, salesPhoto].sort());
      await finish(contractPhoto);
      await finish(salesPhoto);
      await db.exec("delete from course_replay_guide_templates");
      await matureCandidates();
      assert.deepEqual(await claim(), [replayPhoto]);
      await finish(replayPhoto);
      assert.deepEqual(await claim(), []);
    });
  } finally {
    await db.close();
  }
});
