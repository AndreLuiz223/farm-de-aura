/* Farm de Aura · sincronização com Google Apps Script + Planilha.
   Imita a pequena API de banco que o app usa (collection, doc, onSnapshot, set, update, delete),
   guardando tudo numa planilha do Google. Sem URL em config.js, o app roda em modo de teste local. */
(function () {
  var API = (window.FARM_API || '').trim();
  if (!API) return;

  var LS = {
    get: function (k) { try { return localStorage.getItem(k) } catch (e) { return null } },
    set: function (k, v) { try { localStorage.setItem(k, v) } catch (e) {} }
  };
  var rnd = function (n) { var a = new Uint8Array(n), s = '', c = 'abcdefghijkmnopqrstuvwxyz23456789'; (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256 }); for (var i = 0; i < n; i++) s += c[a[i] % c.length]; return s };

  // identidade deste aparelho: id público + chave secreta
  var pid = LS.get('fa-id'), tok = LS.get('fa-tok');
  if (!pid || !tok) { pid = 'p' + rnd(10); tok = rnd(24); LS.set('fa-id', pid); LS.set('fa-tok', tok) }

  var docs = {}, since = 0, loaded = false, subs = [], pending = {}, failing = 0;

  function snap(coll) {
    var list = Object.keys(docs).filter(function (p) { var a = p.split('/'); return a.length === 2 && a[0] === coll })
      .map(function (p) { var d = docs[p]; return { id: p.split('/')[1], exists: true, data: function () { return d }, metadata: { fromCache: false, hasPendingWrites: !!pending[p] } } });
    return { docs: list, size: list.length, empty: !list.length, docChanges: function () { return [] }, metadata: { fromCache: false, hasPendingWrites: false } };
  }
  function notify(colls) {
    subs.forEach(function (s) { if (!colls || colls[s.coll]) { try { s.next(snap(s.coll)) } catch (e) { console.error(e) } } });
  }
  function err(code, msg) { var e = new Error(msg || code); e.code = code; return e }

  function pull() {
    return fetch(API + '?op=pull&since=' + since, { cache: 'no-store' }).then(function (r) { return r.json() }).then(function (r) {
      failing = 0;
      var ch = {};
      (r.rows || []).forEach(function (row) {
        if (pending[row.p]) return; // escrita local mais nova ainda a caminho
        ch[row.p.split('/')[0]] = 1;
        if (row.d) { try { docs[row.p] = JSON.parse(row.d) } catch (e) {} } else delete docs[row.p];
      });
      since = Math.max(since, +r.now || 0);
      if (!loaded) { loaded = true; notify(null) } else if (Object.keys(ch).length) notify(ch);
    }).catch(function () { failing++ });
  }

  function post(body) {
    body.pid = pid; body.tok = tok;
    var adm = LS.get('fa-adm'); if (adm) body.adm = adm;
    return fetch(API, { method: 'POST', body: JSON.stringify(body) })
      .then(function (r) { return r.json() })
      .catch(function () { throw err('unavailable', 'Sem conexão com a planilha') })
      .then(function (r) {
        if (!r || r.ok !== true) throw err(r && r.code === 'forbidden' ? 'invalid_argument' : 'unavailable', r && r.msg);
        return r;
      });
  }

  function merge(a, b) {
    var o = {}, k;
    for (k in a) o[k] = a[k];
    for (k in b) o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) ? merge(a[k], b[k]) : b[k];
    return o;
  }

  function write(path, op, data) {
    var coll = path.split('/')[0], before = docs[path];
    if (op === 'delete') delete docs[path];
    else docs[path] = op === 'update' ? merge(docs[path] || {}, data) : JSON.parse(JSON.stringify(data));
    pending[path] = (pending[path] || 0) + 1;
    var c = {}; c[coll] = 1; notify(c);
    return post({ op: op, p: path, d: op === 'delete' ? null : JSON.stringify(data) }).then(function () {
      pending[path]--; if (!pending[path]) delete pending[path];
    }, function (e) {
      pending[path]--; if (!pending[path]) delete pending[path];
      if (before === undefined) delete docs[path]; else docs[path] = before;
      notify(c); throw e;
    });
  }

  function docRef(path) {
    return {
      id: path.split('/')[1], path: path,
      get: function () { var d = docs[path]; return Promise.resolve({ id: path.split('/')[1], exists: d !== undefined, data: function () { return d }, metadata: {} }) },
      set: function (d) { return write(path, 'set', d) },
      update: function (d) { if (docs[path] === undefined) return Promise.reject(err('invalid_argument', 'Documento não existe')); return write(path, 'update', d) },
      delete: function () { return write(path, 'delete') }
    };
  }
  function collRef(coll) {
    var q = {
      path: coll,
      where: function () { return q }, orderBy: function () { return q }, limit: function () { return q },
      doc: function (id) { return docRef(coll + '/' + (id || rnd(14))) },
      add: function (d) { var r = docRef(coll + '/' + rnd(14)); return r.set(d).then(function () { return r }) },
      get: function () { return Promise.resolve(snap(coll)) },
      onSnapshot: function (next) { var s = { coll: coll, next: next }; subs.push(s); if (loaded) setTimeout(function () { next(snap(coll)) }, 0); return function () { subs = subs.filter(function (x) { return x !== s }) } }
    };
    return q;
  }

  var db = { collection: collRef, doc: function (p) { var a = p.split('/'); return collRef(a[0]).doc(a[1]) } };

  var user = {
    id: function () { return Promise.resolve(pid) },
    isOwner: function () { return Promise.resolve(false) },
    canEdit: function () { return Promise.resolve(false) },
    can: function () { return Promise.resolve(true) },
    me: function () { return Promise.resolve({ id: pid, name: '' }) },
    profiles: function () { return Promise.resolve({}) }
  };

  var assets = {
    upload: function (blob) {
      return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(',')[1]) }; fr.onerror = rej; fr.readAsDataURL(blob) })
        .then(function (b64) { return post({ op: 'photo', b64: b64 }) })
        .then(function (r) { return { id: r.id, url: window.FARM_PHOTO(r.id), sizeBytes: 0, contentType: 'image/jpeg' } });
    },
    delete: function (id) { return post({ op: 'photoDel', id: id }).then(function () { return { deleted: true } }) }
  };

  window.FARM_PHOTO = function (id) { return 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=w1200' };
  window.FARM_ACCESS = {
    code: function () { return pid + '.' + tok },
    isAdmin: function () { return !!LS.get('fa-adm') },
    setAdmin: function (k) {
      k = String(k || '').trim(); if (!k) return Promise.resolve(false);
      return fetch(API, { method: 'POST', body: JSON.stringify({ op: 'adminCheck', pid: pid, tok: tok, adm: k }) }).then(function (r) { return r.json() })
        .then(function (r) { if (r && r.admin) { LS.set('fa-adm', k); return true } return false }).catch(function () { return false });
    },
    clearAdmin: function () { try { localStorage.removeItem('fa-adm') } catch (e) {} },
    login: function (code) { var m = /^(p[a-z0-9]{6,20})\.([a-z0-9]{16,40})$/.exec(String(code || '').trim()); if (!m) return false; LS.set('fa-id', m[1]); LS.set('fa-tok', m[2]); return true }
  };
  function keyBytes(b64) { var s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a }
  function swReg() { return 'serviceWorker' in navigator ? navigator.serviceWorker.ready : Promise.reject(new Error('sem sw')) }
  window.FARM_PUSH = {
    status: function () {
      var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return Promise.resolve(ios && !standalone ? 'ios' : 'unsupported');
      if (Notification.permission === 'denied') return Promise.resolve('denied');
      return swReg().then(function (r) { return r.pushManager.getSubscription() }).then(function (s) { return s ? 'on' : 'off' });
    },
    enable: function () {
      return Notification.requestPermission().then(function (perm) {
        if (perm !== 'granted') return 'denied';
        return fetch(API + '?op=pushKey', { cache: 'no-store' }).then(function (r) { return r.json() }).then(function (k) {
          if (!k || !k.key) throw new Error('sem chave');
          return swReg().then(function (reg) { return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(k.key) }) });
        }).then(function (sub) { return post({ op: 'pushSub', endpoint: sub.endpoint }) }).then(function () { return 'on' });
      });
    },
    disable: function () {
      return swReg().then(function (r) { return r.pushManager.getSubscription() }).then(function (s) { return s ? s.unsubscribe() : null })
        .then(function () { return post({ op: 'pushDel' }) });
    }
  };
  window.claude = { use: function (n) { return Promise.resolve(n === 'db' ? db : n === 'user' ? user : n === 'assets' ? assets : null) } };

  pull();
  setInterval(function () { if (!document.hidden) pull() }, 8000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) pull() });
})();
