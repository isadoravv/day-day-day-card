// Faux Home Assistant pour essayer la carte sans serveur.
(function () {
  const z = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
  const at = (n, h, m) => { const d = day(n); d.setHours(h, m, 0, 0); return d.toISOString(); };
  const T = (summary, meta, notes) => ({ summary, meta, notes });
  const seed = [
    T('Répondre aux mails clients', { d: 30, u: 1, i: 1, t: ['ordi', 'pro'], day: ymd(day(0)) }),
    T('Rentrer du bois pour le poêle', { d: 20, t: ['jardin', 'physique'], day: ymd(day(0)) }),
    T('Arroser les plantes', { d: 5, t: ['maison', 'calme'], day: ymd(day(0)), done: ymd(day(0)) }, null, true),
    T('Facturer l’intervention de mardi', { d: 15, u: 1, i: 1, t: ['ordi', 'admin', 'pro'] }),
    T('Mettre à jour le site Dame de Clic', { d: 90, i: 1, t: ['ordi', 'pro', 'creatif'], s: [{ n: 'Choisir 3 photos' }, { n: 'Réécrire la page Tarifs' }, { n: 'Publier' }] }),
    T('Appeler le garage', { d: 10, u: 1, t: ['appel'] }),
    T('Tailler les rosiers', { d: 60, t: ['jardin', 'physique'] }),
    T('Imprimer la figurine marshmallow', { d: 10, t: ['creatif', 'maison'] }),
    T('Lire 20 minutes', { d: 20, t: ['moi', 'calme'] }),
    T('Trier les photos du téléphone', { d: 45, t: ['ordi', 'calme'] }),
    T('Faire les courses', { d: 45, i: 1, t: ['sortie'] }),
    T('Ranger le petit salon', { d: 30, t: ['maison', 'physique'], day: ymd(day(-1)), done: ymd(day(-1)) }, null, true),
    T('Envoyer le devis à Mme Martin', { d: 15, t: ['ordi', 'pro'], day: ymd(day(-1)), done: ymd(day(-1)) }, null, true),
    T('Préparer le matériel d’intervention', { d: 20, t: ['pro', 'physique'], day: ymd(day(2)) }),
    // tâche découpée en étapes : pas de durée fixée, c'est la somme des étapes qui compte
    T('Nettoyer la cuisine', { t: ['maison', 'physique'], day: ymd(day(0)), s: [
      { n: 'Ranger', d: 10, ok: 1 }, { n: 'Faire la vaisselle', d: 15 }, { n: 'Sortir le compost' },
      { n: 'Nettoyer les comptoirs', d: 5 }, { n: 'Nettoyer l’évier' },
    ] }),
    // routines : elles reviennent toutes seules, l'historique « h » garde les jours faits (1) ou sautés (0)
    T('Sortir Freyja', { d: 30, t: ['sortie', 'physique'], r: 'd', m: 'matin', h: { [ymd(day(-1))]: 1 } }, 'Laisse, sacs, et une friandise dans la poche'),
    T('Remettre du bois dans le poêle', { d: 5, t: ['maison'], r: 'd', m: 'soir' }),
    T('Sortir les poubelles', { d: 5, t: ['maison'], r: [2], m: 'soir' }),
  ];
  let n = 0;
  const desc = (notes, meta) => (notes ? notes + '\n\n' : '') + 'ddd:' + JSON.stringify(meta);
  const items = seed.map((s, i) => ({
    uid: 'u' + (++n), summary: s.summary, description: desc(s.notes, s.meta),
    status: s.meta.done ? 'completed' : 'needs_action',
  }));
  const events = [
    { summary: 'Visio client', start: { dateTime: at(0, 10, 0) }, end: { dateTime: at(0, 11, 0) } },
    { summary: 'Dentiste', location: 'Chartres', start: { dateTime: at(0, 16, 30) }, end: { dateTime: at(0, 17, 15) } },
    { summary: 'Dépannage chez M. Leroy', location: 'Dreux', start: { dateTime: at(1, 9, 0) }, end: { dateTime: at(1, 11, 30) } },
    { summary: 'Marché de Noël', start: { date: ymd(day(3)) }, end: { date: ymd(day(4)) } },
    { summary: 'Atelier bénévoles', start: { dateTime: at(2, 14, 0) }, end: { dateTime: at(2, 16, 0) } },
  ];
  const subs = [];
  const push = () => subs.forEach((cb) => cb({ items: JSON.parse(JSON.stringify(items)) }));
  window.mockHass = {
    states: { 'todo.mes_taches': { state: '0' } },
    themes: { darkMode: matchMedia('(prefers-color-scheme: dark)').matches },
    connection: { subscribeMessage(cb) { subs.push(cb); setTimeout(push, 50); return Promise.resolve(() => {}); } },
    callApi() { return Promise.resolve(events); },
    callService(domain, service, data) {
      if (domain === 'todo' && service === 'add_item') items.push({ uid: 'u' + (++n), summary: data.item, description: data.description, status: 'needs_action' });
      if (domain === 'todo' && service === 'update_item') {
        const it = items.find((i) => i.uid === data.item);
        if (it) { if (data.rename) it.summary = data.rename; if (data.description !== undefined) it.description = data.description; if (data.status) it.status = data.status; }
      }
      if (domain === 'todo' && service === 'remove_item') data.item.forEach((u) => { const k = items.findIndex((i) => i.uid === u); if (k >= 0) items.splice(k, 1); });
      if (domain === 'ai_task') return new Promise((r) => setTimeout(() => r({ response: { data: 'Ouvrir le dossier\nLister ce qui manque\nFaire la première petite partie\nFaire une pause' } }), 900));
      setTimeout(push, 120);
      return Promise.resolve();
    },
  };
})();
