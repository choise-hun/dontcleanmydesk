export type NotesErrorCode = 'unavailable' | 'quota' | 'book_unavailable' | 'empty' | 'write_failed' | 'invalid' | 'default_book';

export class NotesError extends Error {
  constructor(readonly code: NotesErrorCode, message: string = code, readonly cause?: unknown) {
    super(message, { cause });
    this.name = 'NotesError';
  }
}
