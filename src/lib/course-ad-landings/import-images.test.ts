import assert from "node:assert/strict";
import test from "node:test";
import { detailImageUrls, landingArtwork } from "./import-images";
import { youtubeId } from "../post-sales/model";

const page = new URL("https://www.bizupclass.com/free-courses/test");
test("대표이미지를 상세 이미지와 분리하고 랜딩에 직접 지정한 이미지를 우선한다", () => {
  const meta = '<meta property="og:image" content="/cover.jpg">';
  assert.deepEqual(landingArtwork(meta+'<main><img src="/cover.jpg"><img src="/body.png"></main>',page),
    {coverUrl:page.origin+"/cover.jpg",urls:[page.origin+"/body.png"]});
  assert.deepEqual(landingArtwork(meta+'<article><img data-landing-cover src="/new.png"><img src="/body.jpg"></article>',page),
    {coverUrl:page.origin+"/new.png",urls:[page.origin+"/body.jpg"]});
});
test("스트리밍된 상세 이미지만 원본 주소와 원래 순서로 수집한다", () => {
  const html = `<header><img src="/logo.png"></header><main><img src="/cover.png"></main>
    <div hidden id="S:4"><img alt="Detail Image 1" src="/_next/image?url=https%3A%2F%2Fimages.example.org%2Fa&amp;w=1920">
    <img alt="Detail Image 2" data-src="/original.gif" src="data:ignore"></div>
    <footer><img src="/footer.png"></footer>`;
  assert.deepEqual(detailImageUrls(html,page),["https://images.example.org/a",page.origin+"/original.gif"]);
});
test("국내매체와 구글 랜딩의 상세 이미지, 상대경로, 숨김 및 잘못된 링크를 구분한다", () => {
  assert.deepEqual(detailImageUrls(`<main><img alt="강의 상세 이미지 1" src="a.webp"><img src="/other.png">
    <img alt="강의 상세 이미지 2" src="javascript:alert(1)"><div hidden><img alt="강의 상세 이미지 3" src="/hidden"></div></main>`,page),
    [page.origin+"/free-courses/a.webp"]);
  assert.deepEqual(detailImageUrls('<article><img src="/logo.png"><img src="/body.jpg"></article>',page),[page.origin+"/body.jpg"]);
});
test("유튜브 영상 주소에서 안전한 영상 ID만 추출한다", () => {
  for (const prefix of ["youtu.be/","www.youtube.com/watch?v=","m.youtube.com/shorts/","youtube.com/live/"]) {
    assert.equal(youtubeId("https://"+prefix+"aBcDeFg1234"),"aBcDeFg1234");
  }
  assert.equal(youtubeId("https://youtube.com.example.net/watch?v=aBcDeFg1234"),"");
  assert.equal(youtubeId(""),"");
});

test("상세페이지는 원본 공유 제목, 본문 제목, 문서 제목 순으로 가져온다", () => {
  const title = "<title>브라우저 제목</title>";
  const heading = "<header><h1>브랜드</h1></header><main><h1>무료 <b>강의</b><br>1기</h1></main>";
  const og = '<meta property="og:title" content="AI &amp; 영상 [무료]">';
  assert.equal(landingArtwork(title+heading+og,page).title, "AI & 영상 [무료]");
  assert.equal(landingArtwork(title+heading,page).title, "무료 강의 1기");
  assert.equal(landingArtwork(title,page).title, "브라우저 제목");
  assert.equal(landingArtwork("<main></main>",page).title, undefined);
});
