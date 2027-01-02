(function () {
  const S = window.FUTA.store;
  let owner = null, initialized = false, busy = false, direct = [], groups = [], recentDirect = [], recentGroups = [], seen = new Map(), timer;
  const count = list => list.reduce((n, item) => n + Number(item.count || 0), 0);
  function publish(newItems = []) {
    document.dispatchEvent(new CustomEvent('fhs-unread-change', { detail: { newItems } }));
  }
  async function poll() {
    const id = S.currentUser()?.id || null;
    if (id !== owner) { owner = id; initialized = false; direct = []; groups = []; recentDirect = []; recentGroups = []; seen.clear(); if (!id) document.title = 'TeamWork · FUTA HÀ SƠN'; publish(); }
    if (!id || busy) return;
    busy = true;
    try {
      let d, g;
      try {
        const inbox = await S.chatInbox();
        recentDirect = inbox.recentDirect || []; recentGroups = inbox.recentGroups || [];
        d = { status:'fulfilled', value:inbox.direct }; g = { status:'fulfilled', value:inbox.groups };
      } catch (_) { [d, g] = await Promise.allSettled([S.getDirectUnread(), S.getGroupUnread()]); }
      if (S.currentUser()?.id !== id) return;
      if (d.status === 'fulfilled') direct = d.value || [];
      if (g.status === 'fulfilled') groups = g.value || [];
      const items = [...direct.map(x => ({ ...x, kind: 'direct', key: 'd:' + x.peerId })),
        ...groups.map(x => ({ ...x, kind: 'group', key: 'g:' + x.groupId }))];
      const fresh = items.filter(x => initialized && Number(x.latestId) > (seen.get(x.key) || 0));
      items.forEach(x => seen.set(x.key, Math.max(seen.get(x.key) || 0, Number(x.latestId))));
      initialized = true;
      const marks = [];
      const openDirect = window.FUTA.direct?.openConversation?.();
      const openGroup = window.FUTA.groupChat?.openConversation?.();
      if (openDirect?.through && direct.some(x => x.peerId === openDirect.peer)) marks.push(S.markDirectRead(openDirect.peer, openDirect.through));
      if (openGroup?.through && groups.some(x => String(x.groupId) === String(openGroup.group))) marks.push(S.markGroupRead(openGroup.group, openGroup.through));
      if (marks.length) {
        await Promise.allSettled(marks);
        let nd, ng;
        try {
          const inbox = await S.chatInbox();
          recentDirect = inbox.recentDirect || []; recentGroups = inbox.recentGroups || [];
          nd = { status:'fulfilled', value:inbox.direct }; ng = { status:'fulfilled', value:inbox.groups };
        } catch (_) { [nd, ng] = await Promise.allSettled([S.getDirectUnread(), S.getGroupUnread()]); }
        if (nd.status === 'fulfilled') direct = nd.value || [];
        if (ng.status === 'fulfilled') groups = ng.value || [];
      }
      publish(fresh);
    } finally { busy = false; }
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(poll, 250); }
  S.subscribe(() => { if ((S.currentUser()?.id || null) !== owner) schedule(); });
  document.addEventListener('fhs-chat-visible', schedule);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(); });
  setInterval(poll, 15000);
  async function markAll() {
    await Promise.allSettled([...direct.map(x => S.markDirectRead(x.peerId, x.latestId)), ...groups.map(x => S.markGroupRead(x.groupId, x.latestId))]);
    schedule();
  }
  window.FUTA.chatUnread = { direct: () => direct, groups: () => groups, recentDirect: () => recentDirect, recentGroups: () => recentGroups, directCount: () => count(direct), groupCount: () => count(groups), refresh: schedule, markAll };
})();
