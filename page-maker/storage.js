import { normalizeBlock } from "./model.js";
import { availableName } from "./project-template.mjs";

const templateKey = "__default_page_template__";

// Keep the database name and key path used by existing personal projects.
let connection;

function openDatabase() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("lecture-page-maker", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("projects", { keyPath: "id" });
    request.onerror = () => {
      connection = undefined;
      reject(request.error);
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        connection = undefined;
      };
      resolve(db);
    };
  });
  return connection;
}

async function transact(mode, run) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("projects", mode);
    const request = run(transaction.objectStore("projects"));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
  });
}

export async function listProjects() {
  const projects = await transact("readonly", (store) => store.getAll());
  return projects
    .filter(project => project.id !== templateKey)
    .map((project) => ({
      ...project,
      blocks: project.blocks.map(normalizeBlock),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export const getTemplate = () => transact("readonly", store => store.get(templateKey));
export const setTemplate = ({name,blocks}) => transact("readwrite", store =>
  store.put({id:templateKey, name, blocks, kind:"page"}));
export const clearTemplate = () => transact("readwrite", store => store.delete(templateKey));

// Allocate names and insert in one transaction, including simultaneous tabs.
export async function saveProject(project, allowCreate = false, sharedNames = []) {
  const db = await openDatabase();
  return new Promise((resolve,reject)=>{
    const tx = db.transaction("projects","readwrite");
    const store = tx.objectStore("projects");
    const check = store.getKey(project.id);
    let name = project.name;
    check.onsuccess = () => {
      if (check.result !== undefined) { store.put(project); return; }
      if (!allowCreate) { tx.abort(); return; }
      const request = store.getAll();
      request.onsuccess = () => {
        const names = request.result.filter(p=>p.id!==templateKey && p.kind!=="thumb").map(p=>p.name);
        if (project.kind!=="thumb") name = availableName(name, [...names,...sharedNames]);
        store.add({...project,name});
      };
    };
    tx.oncomplete = () => resolve(name);
    tx.onabort = () => reject(tx.error ?? Error("삭제된 파일입니다."));
  });
}
export const deleteProject = (id) =>
  transact("readwrite", (store) => store.delete(id));
