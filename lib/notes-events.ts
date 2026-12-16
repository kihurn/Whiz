// AppNav owns uploading and reading; other screens ask it through these window events.
export const ADD_EVENT = 'whiz:add-lecture'; // detail: { subjectId }
export const READ_EVENT = 'whiz:read-lecture'; // detail: { id, title }
