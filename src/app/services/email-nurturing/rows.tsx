import { useState, type ReactNode } from "react";
const n = (x: number) => x.toLocaleString("ko-KR");
export function Rows({
  heads,
  rows,
  render,
}: {
  heads: string[];
  rows: number;
  render: (i: number) => ReactNode;
}) {
  const [limit, more] = useState(50);
  return (
    <div className="overflow-auto">
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: Math.min(limit, rows) }, (_, i) => (
            <tr key={i}>{render(i)}</tr>
          ))}
        </tbody>
      </table>
      {!rows && <p>표시할 내역이 없습니다.</p>}
      {rows > limit && (
        <button onClick={() => more(limit + 50)}>
          더보기 ({n(rows - limit)})
        </button>
      )}
    </div>
  );
}
