// Brings lists, ticks and settings over from the old address (xzky.github.io), once per device.
// The old address opens this one with "#import=<data>". That part of an address is never sent to a server.
(() => {
  const mark = "#import=", STATE = "checklist-dashboard-v1", VIEW = "checklist-dashboard-view", DONE = "checklist-handover-done";
  if (!location.hash.startsWith(mark)) return;
  const raw = location.hash.slice(mark.length);
  history.replaceState(null, "", location.pathname);
  try {
    if (localStorage.getItem(DONE)) return;
    const { state, view } = JSON.parse(decodeURIComponent(raw));
    const data = JSON.parse(state);
    const okId = (x) => /^[\w-]+$/.test(x.id);
    if (!Array.isArray(data.lists) || !data.lists.every((l) => okId(l) && Array.isArray(l.items) && l.items.every(okId))) return;
    if (localStorage.getItem(STATE) && !confirm("Bring over the lists and ticks from the old checklist address? They replace the ones here.")) return;
    localStorage.setItem(STATE, state);
    if (view) localStorage.setItem(VIEW, view);
    localStorage.setItem(DONE, "1");
  } catch {}
})();
