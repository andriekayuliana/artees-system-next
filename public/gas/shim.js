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
        var srvVer = resp.headers && resp.headers.get ? resp.headers.get('X-App-Asset-Version') : '';
        var cliVer = window.__GAS_CLIENT_VERSION__ || '';
        if (srvVer && cliVer && srvVer !== cliVer && !window.__GAS_UPDATE_BANNER_SHOWN__) {
          window.__GAS_UPDATE_BANNER_SHOWN__ = true;
          try {
            var bar = document.createElement('div');
            bar.id = 'arteesUpdateNoticeBar';
            bar.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99999;background:#1e293b;color:#fff;padding:8px 14px;border-radius:999px;font-size:12px;font-weight:700;display:flex;align-items:center;gap:10px;box-shadow:0 10px 25px rgba(0,0,0,0.25);';
            bar.innerHTML = '<span>🔄 Ada update sistem terbaru</span><button type="button" onclick="window.location.reload()" style="background:#38bdf8;color:#0f172a;border:none;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:800;cursor:pointer;">Muat Ulang Sekarang</button>';
            document.body.appendChild(bar);
          } catch (_e2) {}
        }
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

  window.__ARTEES_NEXT_SHIM__ = true;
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

  window.runGasToNeonSync = function (e) {
    if (e && e.preventDefault) e.preventDefault();
    var uname = (document.getElementById('migGasUser') && document.getElementById('migGasUser').value || '').trim();
    var pwd = (document.getElementById('migGasPass') && document.getElementById('migGasPass').value || '');
    var btn = document.getElementById('btnRunGasSync');
    var box = document.getElementById('migResultBox');
    if (!uname || !pwd) {
      if (typeof window.showToast === 'function') window.showToast('Username & Password Owner GAS wajib diisi!', 'error');
      return;
    }
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> Menarik data dari Google Sheets...';
    }
    if (box) box.innerHTML = '';

    var tok = (window.appState && window.appState.token) || localStorage.getItem('artees_token') || '';
    fetch('/api/migrate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(tok ? { Authorization: 'Bearer ' + tok } : {})
      },
      credentials: 'include',
      body: JSON.stringify({ username: uname, password: pwd })
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, data: j }; }); })
      .then(function (res) {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '⬇️ Tarik &amp; Sinkronkan Data Sekarang';
        }
        if (!res.ok || !res.data || !res.data.success) {
          var errMsg = (res.data && res.data.error) || 'Gagal sinkronisasi data.';
          if (box) {
            box.innerHTML = '<div style="margin-top:12px;padding:12px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#dc2626;font-size:12px;font-weight:600;">⚠️ ' + errMsg + '</div>';
          }
          if (typeof window.showToast === 'function') window.showToast(errMsg, 'error');
          return;
        }
        var stats = res.data.stats || {};
        var badges = Object.keys(stats).map(function (k) {
          return '<div style="background:#fff;border:1px solid #bbf7d0;border-radius:8px;padding:8px 10px;">' +
            '<div style="font-size:10px;color:#64748b;text-transform:uppercase;font-weight:700;">' + k + '</div>' +
            '<div style="font-size:15px;font-weight:800;color:#0f172a;">' + Number(stats[k] || 0).toLocaleString('id-ID') + '</div>' +
          '</div>';
        }).join('');
        if (box) {
          box.innerHTML = '<div style="margin-top:14px;padding:14px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;">' +
            '<div style="font-size:13px;font-weight:800;color:#166534;margin-bottom:10px;">✅ Migrasi &amp; Sinkronisasi ke Neon PostgreSQL Berhasil!</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;">' + badges + '</div>' +
          '</div>';
        }
        if (typeof window.showToast === 'function') window.showToast('Data Google Sheets berhasil disinkronkan ke Neon!', 'success');
        if (typeof window.loadAppBrandingLogo === 'function') window.loadAppBrandingLogo();
      })
      .catch(function (err) {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = '⬇️ Tarik &amp; Sinkronkan Data Sekarang';
        }
        var m = err && err.message ? err.message : 'Gagal terhubung ke server migrasi.';
        if (box) {
          box.innerHTML = '<div style="margin-top:12px;padding:12px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#dc2626;font-size:12px;font-weight:600;">⚠️ ' + m + '</div>';
        }
      });
  };
})();
