// Use the same canonical form before detecting identifiers split by pasted
// zero-width characters or entered using a full-width keyboard.
const canonical = (text: string) => text.normalize("NFKC").replace(/\p{Cf}/gu, "");

const email = /(?<![\p{L}\p{N}.!#$%&'*+/=?^_`{|}~-])[\p{L}\p{N}.!#$%&'*+/=?^_`{|}~-]+@[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)*/giu;
const localPhone = /(?<![\d-])(?:(?:10[-. ]?)?\d{3,4}[-.]\d{4}|1[568]\d{2} \d{4})(?![\d-])/gu;
const domain = /(?<![\w.@-])(?:[a-z0-9-]{1,63}\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]+)\b(?:[/?#:][^\s<>"']*)?/giu;
const koreanPhone = /(?<!\d)(?:(?:\+?82[-. ()]*)(?:0[-. ()]*)?(?:1\d|2|[3-8]\d{1,2})|\(?0(?:1\d|2|[3-8]\d{1,2})\)?)[-. ()]*\d{3,4}[-. ]*\d{4}(?!\d)/gu;
const internationalPhone = /(?<![\w+])\+[1-9]\d{0,2}(?:[-. ()]*\d){7,12}(?!\d)/gu;
const credential = /(?:\bBearer\s+[a-z0-9._~+/=-]+|\b(?:sk-(?:proj-)?|gh[pousr]_)[a-z0-9_-]{12,}|\beyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+|(?:access[_-]?token|refresh[_-]?token|api[_-]?key|token|password|입장\s*코드|비밀번호|인증\s*(?:번호|키))[\s"']*[:=：][\s"']*[^\s&,;"'<>]+)/giu;
const labeledAccount = /(?:계좌(?:\s*번호)?|(?:은행|뱅크)\s*(?:계좌)?|account(?:\s*(?:number|no\.?))?)\s*[:=#]?\s*(\d(?:[- ]?\d){6,19})(?!\d)/giu;
const accountGroups = /(?<![\d-])\d{2,6}(?:-\d{2,8}){1,4}(?![\d-])/gu;
const longNumber = /(?<![\d,])\d{9,}(?![\d,]|\s*원)/gu;
const marker = /\[(?:링크|이메일|연락처|식별정보|계좌번호|이름)\]/gu;

const accessCode = /(?:입장\s*(?:코드|번호)|인증\s*(?:코드|번호)|비밀\s*번호|비번|pass(?:word|code)|entry\s*code)(?:(?:은|는|이|가)\s*[:=#]?\s*|\s*[:=#]\s*|\s+)["']?[^\s"'&,;<>]+/giu;
const phoneSuffix = /(?:(?:휴대폰|핸드폰|휴대전화|전화번호|연락처|전화)\s*(?:의\s*)?)?(?:뒤|뒷|끝)\s*(?:네|4)?\s*자리(?:는|가)?\s*[:=#]?\s*\d{4}(?!\d)/gu;

export function redactSearchText(value: string) {
  return canonical(value)
    .replace(accessCode, match => /\s(?:설정|재설정|변경|확인|안내|관리|입력|찾기)$/u.test(match) ? match : "[식별정보]")
    .replace(phoneSuffix, "[연락처]")
    .replace(credential, "[식별정보]")
    .replace(/(?:[a-z][a-z0-9+.-]{0,15}:\/\/|www\.)[^\s<>"']+/giu, "[링크]")
    .replace(email, "[이메일]")
    .replace(domain, "[링크]")
    .replace(labeledAccount, (match, digits: string) => match.replace(digits, "[계좌번호]"))
    .replace(koreanPhone, "[연락처]")
    .replace(internationalPhone, "[연락처]")
    .replace(localPhone, "[연락처]")
    .replace(accountGroups, match => match.replaceAll("-", "").length >= 9 ? "[식별정보]" : match)
    .replace(longNumber, "[식별정보]");
}

type NameNode = { children: Map<string, NameNode>; complete?: boolean };
export type EmbeddingNameMask = (text: string, sourceNames?: readonly string[]) => string;

function nameTree(names: readonly string[]) {
  const root: NameNode = { children: new Map() };
  for (const name of names) {
    const key = canonical(name).toLowerCase().replace(/\s/gu, "");
    if (!key) continue;
    let node = root;
    for (const ch of key) {
      let next = node.children.get(ch);
      if (!next) {
        next = { children: new Map() };
        node.children.set(ch, next);
      }
      node = next;
    }
    node.complete = true;
  }
  return root;
}

export function createEmbeddingNameMask(names: readonly string[]): EmbeddingNameMask {
  const root = nameTree(names);
  return (text, sourceNames) => {
    const roots = sourceNames?.length ? [root, nameTree(sourceNames)] : [root];
    if (roots.every(tree => !tree.children.size)) return text;
    const chars = Array.from(text);
    const masked: string[] = [];
    let coveredUntil = 0;
    for (let i = 0; i < chars.length; i++) {
      const alreadyMasked = i < coveredUntil;
      // Evaluate both dictionaries against the original text. Overlapping names
      // can extend a previous match, including names that start inside it.
      for (let node of roots) {
        for (let j = i; j < chars.length; j++) {
          if (j > i && /\s/u.test(chars[j])) continue;
          const next = node.children.get(chars[j].toLowerCase());
          if (!next) break;
          node = next;
          if (node.complete) coveredUntil = Math.max(coveredUntil, j + 1);
        }
      }
      if (i >= coveredUntil) masked.push(chars[i]);
      else if (!alreadyMasked) masked.push("[이름]");
    }
    return masked.join("");
  };
}

export function prepareEmbeddingText(value: string, identifiers: readonly string[] = [], workspaceMask?: EmbeddingNameMask): string | null {
  let text = redactSearchText(value).replace(accessCode, "[식별정보]");
  if (workspaceMask) text = workspaceMask(text, identifiers);
  else if (identifiers.length) text = createEmbeddingNameMask(identifiers)(text);
  // A phone suffix, ID, or a bare label attached to an identifier belongs to
  // local exact search. The provider receives only queries with useful words.
  const words = text.replace(marker, " ")
    .replace(/(?:계좌\s*번호|계좌|이메일|전화\s*번호|연락처|은행|이름|e-mail|email|phone|account|mailto|tel)/giu, " ");
  return /[\p{L}]{2,}/u.test(words) ? text.trim() : null;
}

export function prepareEmbeddingChunks(value: string, identifiers: readonly string[] = [], workspaceMask?: EmbeddingNameMask): string[] {
  const sanitized = prepareEmbeddingText(value, identifiers, workspaceMask);
  if (!sanitized) return [];
  const chars = Array.from(sanitized);
  const chunks: string[] = [];
  const stride = 1024;
  const overlap = 150;
  for (let start = 0; start < chars.length; start += stride) {
    chunks.push(chars.slice(start, start + stride + overlap).join(""));
    if (start + stride + overlap >= chars.length) break;
  }
  return chunks;
}

export async function embedSearchText<T>(
  value: string, identifiers: readonly string[], embed: (sanitized: string) => Promise<T>,
): Promise<T | null> {
  const text = prepareEmbeddingText(value, identifiers);
  return text ? embed(text) : null;
}
