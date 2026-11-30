/**
 * ARTEES SYSTEM - Google Apps Script (google.script.run) -> Next.js Neon RPC Bridge
 * Keeps 100% of the exact GAS frontend UI & JS engine intact while routing all server calls
 * to /api/gas-rpc/[fn] (Neon PostgreSQL + Prisma).
 */
(function () {
  function invokeRpc(fnName, args, successCb, failureCb) {
    fetch('/api/gas-rpc/' + encodeURIComponent(fnName), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ args: args })
    })
      .then(function (resp) {
        return resp.text().then(function (txt) {
          var parsed = null;
          try {
            parsed = txt ? JSON.parse(txt) : null;
          } catch (_e) {
            parsed = null;
          }
          return { ok: resp.ok, status: resp.status, body: parsed, raw: txt };
        });
      })
      .then(function (res) {
        if (!res.ok || (res.body && res.body.__rpcError)) {
          var errMsg =
            (res.body && res.body.error) ||
            (res.body && res.body.message) ||
            'Terjadi kesalahan server (' + res.status + ')';
          if (typeof failureCb === 'function') {
            failureCb(new Error(errMsg));
          }
          return;
        }
        var result = res.body ? res.body.result : null;
        if (typeof successCb === 'function') {
          successCb(result);
        }
      })
      .catch(function (err) {
        if (typeof failureCb === 'function') {
          failureCb(err instanceof Error ? err : new Error(String(err || 'Network error')));
        }
      });
  }

  function createRunner(successCb, failureCb) {
    return new Proxy(
      {},
      {
        get: function (_target, prop) {
          if (prop === 'withSuccessHandler') {
            return function (fn) {
              return createRunner(fn, failureCb);
            };
          }
          if (prop === 'withFailureHandler') {
            return function (fn) {
              return createRunner(successCb, fn);
            };
          }
          if (typeof prop !== 'string') return undefined;
          return function () {
            var args = Array.prototype.slice.call(arguments);
            invokeRpc(prop, args, successCb, failureCb);
          };
        }
      }
    );
  }

  window.google = window.google || {};
  window.google.script = window.google.script || {};
  window.google.script.run = createRunner(null, null);

  if (typeof window.openLupaPasswordModal !== 'function') {
    window.openLupaPasswordModal = function () {
      if (typeof window.openModal === 'function') {
        window.openModal(
          '<div class="modal-card" style="max-width:420px;">' +
            '<div class="modal-header"><h3>Lupa Kata Sandi</h3><button class="btn-icon btn-secondary" onclick="closeModal()">✕</button></div>' +
            '<div class="modal-body">' +
              '<p style="font-size:13px;color:#334155;line-height:1.6;">Untuk keamanan akses sistem, silakan hubungi <strong>Owner</strong> atau <strong>Admin Operasional</strong> agar sandi akun Anda di-reset melalui menu <em>Pengaturan → Manajemen Pengguna</em>.</p>' +
              '<div style="margin-top:16px;text-align:right;"><button class="btn btn-primary" onclick="closeModal()">Mengerti</button></div>' +
            '</div>' +
          '</div>'
        );
      } else {
        alert('Hubungi Owner/Admin untuk mereset password Anda melalui menu Pengaturan.');
      }
    };
  }
})();
