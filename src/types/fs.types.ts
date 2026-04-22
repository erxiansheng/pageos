export interface FSMeta {
  uuid: string;
  name: string;
  type: 'file' | 'directory';
  parent: string;
  size: number;
  mimeType: string;
  createdAt: number;
  modifiedAt: number;
}

export interface FSIndex {
  [path: string]: string[]; // path -> child uuids
}

export type FileContent = string; // text or base64

export interface UploadedFile {
  name: string;
  content: string; // base64 or text
  mimeType: string;
  size: number;
}
