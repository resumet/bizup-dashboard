import { normalizeBlock } from "./model.js";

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
    .map((project) => ({
      ...project,
      blocks: project.blocks.map(normalizeBlock),
    }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export const saveProject = (project) =>
  transact("readwrite", (store) => store.put(project));
export const deleteProject = (id) =>
  transact("readwrite", (store) => store.delete(id));
