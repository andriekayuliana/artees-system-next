/**
 * ARTEES SYSTEM - Google Apps Script (google.script.run) -> Next.js Neon RPC Bridge
 * Keeps 100% of the exact GAS frontend UI & JS engine intact while routing all server calls
 * to /api/gas-rpc/[fn] (Neon PostgreSQL + Prisma).
 */
(function () {
  function escVerText(v) {
    return String(v || '').replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch;
    });
  }

  window.arteesReloadForUpdate = function () {
    try {
      window.location.reload();
    } catch (_e) {
      window.location.href = window.location.href;
    }
  };

  function ensureStickyUpdateBanner(srvVer) {
    try {
      if (document.getElementById('arteesUpdateNoticeBar')) return;
      var bar = document.createElement('div');
      bar.id = 'arteesUpdateNoticeBar';
      bar.style.cssText =
        'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:99990;' +
        'background:linear-gradient(90deg,#ea580c,#dc2626);color:#ffffff;padding:10px 16px;' +
        'border-radius:14px;border:2px solid #fed7aa;font-size:13px;font-weight:800;' +
        'display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:center;' +
        'max-width:94vw;box-shadow:0 14px 32px rgba(220,38,38,0.35);';
      bar.innerHTML =
        '<span>⚠️ ADA UPDATE SISTEM (' + escVerText(srvVer) + ') — Harap Refresh Halaman!</span>' +
        '<button type="button" onclick="window.arteesReloadForUpdate()" ' +
          'style="background:#ffffff;color:#b91c1c;border:none;border-radius:999px;padding:6px 14px;font-size:12px;font-weight:900;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,0.15);">' +
          '🔄 Refresh Sekarang' +
        '</button>';
      document.body.appendChild(bar);
    } catch (_eBar) {}
  }

  window.snoozeAppUpdateNotice = function () {
    try {
      var modal = document.getElementById('arteesUpdateModal');
      if (modal) modal.remove();
      window.__GAS_UPDATE_MODAL_OPEN__ = false;
      window.__GAS_UPDATE_SNOOZE_UNTIL__ = Date.now() + 60000;
      if (window.__GAS_UPDATE_SNOOZE_TIMER__) clearTimeout(window.__GAS_UPDATE_SNOOZE_TIMER__);
      window.__GAS_UPDATE_SNOOZE_TIMER__ = setTimeout(function () {
        if (window.__GAS_LATEST_SERVER_VERSION__) {
          showBigUpdateModal(window.__GAS_LATEST_SERVER_VERSION__, window.__GAS_CLIENT_VERSION__ || '');
        }
      }, 60000);
    } catch (_eSnooze) {}
  };

  function showBigUpdateModal(srvVer, cliVer) {
    try {
      if (document.getElementById('arteesUpdateModal')) return;
      window.__GAS_UPDATE_MODAL_OPEN__ = true;
      var wrap = document.createElement('div');
      wrap.id = 'arteesUpdateModal';
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      wrap.style.cssText =
        'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,0.72);' +
        'backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:16px;';
      wrap.innerHTML =
        '<div style="width:100%;max-width:450px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.45);border:1px solid #cbd5e1;font-family:inherit;">' +
          '<div style="background:linear-gradient(135deg,#1d4ed8 0%,#0f172a 100%);padding:20px 22px;color:#ffffff;text-align:center;">' +
            '<div style="font-size:34px;line-height:1;margin-bottom:8px;">🚀</div>' +
            '<div style="display:inline-block;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.28);padding:3px 10px;border-radius:999px;font-size:10.5px;font-weight:800;letter-spacing:0.6px;margin-bottom:8px;">PEMBARUAN SISTEM ARTEES</div>' +
            '<h2 style="margin:0;font-size:19px;font-weight:900;color:#ffffff;">ADA UPDATE SISTEM TERBARU!</h2>' +
          '</div>' +
          '<div style="padding:20px 22px;text-align:center;">' +
            '<p style="margin:0 0 14px;font-size:13.5px;line-height:1.55;color:#1e293b;font-weight:600;">' +
              'Aplikasi baru saja diperbarui. Silakan klik tombol di bawah untuk <strong>Refresh / Muat Ulang Halaman</strong> agar fitur &amp; perbaikan terbaru langsung aktif.' +
            '</p>' +
            '<div style="display:inline-flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:6px 12px;margin-bottom:16px;font-size:11px;color:#475569;font-weight:700;">' +
              '<span>Versi Anda: <code>' + escVerText(cliVer) + '</code></span>' +
              '<span style="color:#2563eb;">→</span>' +
              '<span style="color:#15803d;">Terbaru: <code>' + escVerText(srvVer) + '</code></span>' +
            '</div>' +
            '<button type="button" onclick="window.arteesReloadForUpdate()" ' +
              'style="width:100%;padding:13px 18px;background:#16a34a;color:#ffffff;border:none;border-radius:12px;font-size:14.5px;font-weight:900;cursor:pointer;box-shadow:0 8px 20px rgba(22,163,74,0.32);">' +
              '🔄 Refresh / Muat Ulang Halaman Sekarang' +
            '</button>' +
            '<button type="button" onclick="window.snoozeAppUpdateNotice()" ' +
              'style="width:100%;margin-top:9px;padding:9px 14px;background:#f8fafc;color:#475569;border:1px solid #cbd5e1;border-radius:10px;font-size:12px;font-weight:700;cursor:pointer;">' +
              '⏳ Tunda 1 Menit (Sedang Mengetik)' +
            '</button>' +
          '</div>' +
        '</div>';
      document.body.appendChild(wrap);
    } catch (_eMod) {}
  }

  function handleDetectedAssetVersion(srvVer) {
    var cliVer = window.__GAS_CLIENT_VERSION__ || '';
    if (!srvVer || !cliVer || srvVer === cliVer) return;
    window.__GAS_LATEST_SERVER_VERSION__ = srvVer;
    ensureStickyUpdateBanner(srvVer);
    var snoozeUntil = window.__GAS_UPDATE_SNOOZE_UNTIL__ || 0;
    if (Date.now() >= snoozeUntil && !window.__GAS_UPDATE_MODAL_OPEN__) {
      showBigUpdateModal(srvVer, cliVer);
    }
  }

  var lastVersionPollAt = 0;
  function checkLatestServerVersion(force) {
    var now = Date.now();
    if (!force && now - lastVersionPollAt < 15000) return;
    lastVersionPollAt = now;
    fetch('/api/version?_t=' + now, { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        var hdrVer = r.headers && r.headers.get ? r.headers.get('X-App-Asset-Version') : '';
        return r.json().then(function (j) {
          return (j && j.version) || hdrVer || '';
        }).catch(function () {
          return hdrVer || '';
        });
      })
      .then(function (srvVer) {
        if (srvVer) handleDetectedAssetVersion(srvVer);
      })
      .catch(function () {});
  }

  if (!window.__GAS_VERSION_POLLER_STARTED__) {
    window.__GAS_VERSION_POLLER_STARTED__ = true;
    setInterval(function () {
      if (!document.hidden) checkLatestServerVersion(true);
    }, 60000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) checkLatestServerVersion(false);
    });
  }

  function invokeRpc(fnName, args, successCb, failureCb) {
    fetch('/api/gas-rpc/' + encodeURIComponent(fnName), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ args: args })
    })
      .then(function (resp) {
        var srvVer = resp.headers && resp.headers.get ? resp.headers.get('X-App-Asset-Version') : '';
        if (srvVer) handleDetectedAssetVersion(srvVer);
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
