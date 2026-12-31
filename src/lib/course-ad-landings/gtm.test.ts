import assert from "node:assert/strict";
import test from "node:test";
import { landingTags, parseGtmInput } from "./gtm";

test("GTM ID 또는 공식 코드에서 컨테이너 한 개만 저장한다",()=>{
  const id = "GTM-AB12CD34";
  const code = '<script>j.src="https://www.googletagmanager.com/gtm.js?id="+i;run("'+id+'")</script>';
  const frame = '<noscript><iframe src="https://www.googletagmanager.com/ns.html?id='+id+'"></iframe></noscript>';
  for(const input of [id, "  gtm-ab12cd34 ",code,frame,code+frame]) assert.equal(parseGtmInput(input),id);
  assert.equal(parseGtmInput(code+frame.replace(id,"GTM-XXXXX")),null);
  assert.equal(parseGtmInput("G-AB12CD34"),null);
  assert.equal(parseGtmInput(" "), "");
});

test("미설정 또는 유효하지 않은 값은 태그를 출력하지 않는다",()=>{
  for(const input of ["",undefined,"GTM-ABCDE</script>","GTM-ABCD'"]) assert.equal(landingTags(input),null);
  const tags = landingTags("GTM-AB1234");
  assert.ok(tags?.loader.includes("gtm.js?id=GTM-AB1234"));
  assert.ok(tags?.fallback.includes("ns.html?id=GTM-AB1234"));
});
