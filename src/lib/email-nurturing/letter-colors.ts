export function contrast(hex:string) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  return r*299+g*587+b*114 >= 150000 ? "#101e39" : "#ffffff";
}
export const colorHex = (input:unknown) => typeof input==="string" && /^#[a-f0-9]{6}$/i.test(input) ? input : undefined;
