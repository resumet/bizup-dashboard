"use client";
export default function ErrorView({reset}:{reset:()=>void}){
  return <main className="mx-auto max-w-md p-8 text-center">콘텐츠를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.
    <button className="mt-4 block w-full rounded-lg bg-blue-700 p-3 text-white" onClick={reset}>다시 시도</button></main>;
}
