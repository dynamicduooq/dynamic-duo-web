// Điều hướng bằng phần sau dấu # của địa chỉ, có hỏi lại khi còn thay đổi chưa lưu.
import { confirmBox } from './util.js';
let dirty = false, current = '', render = () => {};
export const setDirty = (v) => { dirty = v; };
export const path = () => decodeURIComponent(location.hash.replace(/^#/, '')) || '/';
export function go(to) {
  if (path() === to) { current = to; render(to); } else location.hash = `#${to}`;
}
export function start(fn) {
  render = fn;
  window.addEventListener('hashchange', async () => {
    const next = path();
    if (dirty) {
      history.replaceState(null, '', `#${encodeURI(current)}`);
      if (!await confirmBox({ title: 'Rời trang mà chưa lưu?', body: 'Những thay đổi chưa lưu trên trang này sẽ mất.', ok: 'Rời đi', danger: true })) return;
      dirty = false; location.hash = `#${next}`;
      return;
    }
    current = next; render(next);
  });
  window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  current = path(); render(current);
}
export const reload = () => render(current);
