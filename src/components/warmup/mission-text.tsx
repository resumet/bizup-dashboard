import {marked,type Token} from "marked";

// Only render document formatting. Never execute raw HTML or load embedded media.
function render(tokens:Token[]):React.ReactNode {
  return tokens.map((t,i)=>{
    const children=()=>"tokens" in t&&t.tokens?render(t.tokens):("text" in t?t.text:t.raw);
    switch(t.type){
      case "space":return null;
      case "strong":return <strong key={i}>{children()}</strong>;
      case "em":return <em key={i}>{children()}</em>;
      case "br":return <br key={i}/>;
      case "heading":return <h3 key={i} className="font-bold">{children()}</h3>;
      case "paragraph":return <p key={i} className="whitespace-pre-line">{children()}</p>;
      case "blockquote":return <blockquote key={i} className="border-l-4 pl-3">{children()}</blockquote>;
      case "list":{
        const Tag=t.ordered?"ol":"ul";
        return <Tag key={i} className={t.ordered?"list-decimal pl-5":"list-disc pl-5"}>{t.items.map((item:{tokens:Token[]},j:number)=><li key={j}>{render(item.tokens??[])}</li>)}</Tag>;
      }
      case "table":return <table key={i} className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
        <thead><tr>{t.header.map((cell:{tokens:Token[]},j:number)=><th key={j} className="border bg-slate-50 p-2">{render(cell.tokens)}</th>)}</tr></thead>
        <tbody>{t.rows.map((row:{tokens:Token[]}[],j:number)=><tr key={j}>{row.map((cell,k)=><td key={k} className="border p-2">{render(cell.tokens)}</td>)}</tr>)}</tbody>
      </table>;
      default:return <span key={i}>{children()}</span>;
    }
  });
}
export function MissionText({value,markdown}:{value:string;markdown?:boolean}){
  return markdown?<div className="space-y-3 leading-7">{render(marked.lexer(value))}</div>:<p className="whitespace-pre-wrap leading-7">{value}</p>;
}
