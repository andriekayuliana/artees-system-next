/**
 * ARTEES BUSINESS MANAGEMENT SYSTEM
 * File: Scripts.html
 * Single Page Application State Engine, In-Memory Caching & Safe API Caller
 * Standar Arsitektur: ZettBOT Core v4.1 (by Zettbos)
 */

var appState = {
  token: localStorage.getItem('artees_token') || '',
  user: JSON.parse(localStorage.getItem('artees_user') || 'null'),
  currentTab: 'dashboard',
  cache: {},
  pendingActions: false
};

// ============================================================================
// ARTEES PILL PAGINATION ENGINE (10 / 25 / 50, Default: 25)
// ============================================================================
window.arteesPaginationRegistry = window.arteesPaginationRegistry || {};

function normalizeArteesPageSize(val) {
  var n = parseInt(val, 10);
  if (n === 10 || n === 25 || n === 50) return n;
  return 25;
}

function getClientPageSlice(list, stateObj) {
  var arr = Array.isArray(list) ? list : [];
  if (!stateObj || typeof stateObj !== 'object') stateObj = {};
  var pageSize = normalizeArteesPageSize(stateObj.pageSize);
  var totalItems = arr.length;
  var totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  var page = parseInt(stateObj.page, 10) || 1;
  if (page < 1) page = 1;
  if (page > totalPages) page = totalPages;
  stateObj.page = page;
  stateObj.pageSize = pageSize;
  var startIdx = (page - 1) * pageSize;
  return {
    pageItems: arr.slice(startIdx, startIdx + pageSize),
    page: page,
    pageSize: pageSize,
    totalItems: totalItems,
    totalPages: totalPages,
    startIdx: startIdx
  };
}

function getArteesPaginationTokens(page, totalPages) {
  if (totalPages <= 7) {
    var all = [];
    for (var i = 1; i <= totalPages; i++) all.push(i);
    return all;
  }
  var tokens = [1];
  var winStart = Math.max(2, page - 1);
  var winEnd = Math.min(totalPages - 1, page + 1);
  if (page <= 3) {
    winStart = 2;
    winEnd = 4;
  } else if (page >= totalPages - 2) {
    winStart = totalPages - 3;
    winEnd = totalPages - 1;
  }
  if (winStart > 2) tokens.push('...');
  for (var p = winStart; p <= winEnd; p++) tokens.push(p);
  if (winEnd < totalPages - 1) tokens.push('...');
  tokens.push(totalPages);
  return tokens;
}

function buildArteesPaginationHtml(opts) {
  if (!opts || !opts.key) return '';
  var totalItems = parseInt(opts.totalItems, 10) || 0;
  if (totalItems <= 0) return '';
  var pageSize = normalizeArteesPageSize(opts.pageSize);
  var totalPages = Math.max(1, parseInt(opts.totalPages, 10) || Math.ceil(totalItems / pageSize));
  var page = Math.min(Math.max(1, parseInt(opts.page, 10) || 1), totalPages);
  var safeKey = String(opts.key).replace(/'/g, "\\'");

  window.arteesPaginationRegistry[opts.key] = {
    page: page,
    pageSize: pageSize,
    totalPages: totalPages,
    onChange: opts.onChange
  };

  var startRow = ((page - 1) * pageSize) + 1;
  var endRow = Math.min(totalItems, page * pageSize);
  var tokens = getArteesPaginationTokens(page, totalPages);

  var sizeBtns = [10, 25, 50].map(function(sz) {
    var isAct = (sz === pageSize);
    return '<button type="button" class="artees-pag-size-btn ' + (isAct ? 'active' : '') + '" onclick="handleArteesPagSize(\'' + safeKey + '\', ' + sz + ', this)">' +
      (isAct ? (sz + ' Items') : sz) +
    '</button>';
  }).join('');

  var numBtns = tokens.map(function(tk) {
    if (tk === '...') return '<span class="artees-pag-dots">...</span>';
    var isCur = (tk === page);
    return '<button type="button" class="artees-pag-btn is-num ' + (isCur ? 'active' : '') + '" ' +
      (isCur ? 'aria-current="page"' : 'onclick="handleArteesPagPage(\'' + safeKey + '\', ' + tk + ', this)"') + '>' + tk + '</button>';
  }).join('');

  var prevDis = (page <= 1);
  var nextDis = (page >= totalPages);

  return '<div class="artees-pag-wrap' + (opts.floating ? ' is-floating' : '') + '">' +
    '<div class="artees-pag-left">' +
      '<div class="artees-pag-info-capsule">' +
        '<span>Menampilkan <strong>' + startRow + '–' + endRow + ' / ' + totalItems + '</strong></span>' +
        '<span style="opacity:0.45;">•</span>' +
        '<span>Hal <strong>' + page + '</strong>/' + totalPages + '</span>' +
      '</div>' +
      '<div class="artees-pag-capsule" title="Jumlah item per halaman">' +
        sizeBtns +
      '</div>' +
    '</div>' +
    '<div class="artees-pag-right">' +
      '<div class="artees-pag-capsule" role="navigation" aria-label="Pagination">' +
        '<button type="button" class="artees-pag-btn is-prev" ' + (prevDis ? 'disabled' : 'onclick="handleArteesPagPage(\'' + safeKey + '\', ' + (page - 1) + ', this)"') + '>Previous</button>' +
        numBtns +
        '<button type="button" class="artees-pag-btn is-next" ' + (nextDis ? 'disabled' : 'onclick="handleArteesPagPage(\'' + safeKey + '\', ' + (page + 1) + ', this)"') + '>Next</button>' +
      '</div>' +
    '</div>' +
  '</div>';
}

function scrollArteesPagSectionIntoView(triggerEl) {
  if (!triggerEl || !triggerEl.closest) return;
  var target = triggerEl.closest('.content-card') || triggerEl.closest('#floorCardsContainer') || triggerEl.closest('.artees-pag-wrap');
  if (target && target.getBoundingClientRect) {
    var rect = target.getBoundingClientRect();
    if (rect.top < 12) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}

function handleArteesPagPage(key, targetPage, triggerEl) {
  var reg = window.arteesPaginationRegistry && window.arteesPaginationRegistry[key];
  if (!reg || typeof reg.onChange !== 'function') return;
  var nextPage = Math.min(Math.max(1, parseInt(targetPage, 10) || 1), reg.totalPages || 1);
  if (nextPage === reg.page) return;
  scrollArteesPagSectionIntoView(triggerEl);
  reg.onChange(nextPage, reg.pageSize);
}

function handleArteesPagSize(key, newSize, triggerEl) {
  var reg = window.arteesPaginationRegistry && window.arteesPaginationRegistry[key];
  if (!reg || typeof reg.onChange !== 'function') return;
  var sz = normalizeArteesPageSize(newSize);
  if (sz === reg.pageSize) return;
  scrollArteesPagSectionIntoView(triggerEl);
  reg.onChange(1, sz);
}

function extractDriveFileId(url) {
  if (!url) return '';
  var s = String(url).trim();
  if (!s || s.indexOf('data:') === 0 || s.indexOf('blob:') === 0) return '';
  var m = s.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/i);
  if (m && m[1]) return m[1];
  m = s.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,120})(?:[\/=?&#]|$)/i);
  if (m && m[1]) return m[1];
  return '';
}

function resolveArteesImgUrl(url, sz) {
  if (!url) return '';
  var s = String(url).trim();
  if (!s || s.indexOf('data:') === 0 || s.indexOf('blob:') === 0) return s;
  var sizeStr = sz || 'w480';
  var isGasFrame = (typeof google !== 'undefined' && google.script && google.script.run);
  if (!isGasFrame && window.location && window.location.protocol !== 'file:') {
    var id = extractDriveFileId(s);
    if (id) {
      return '/api/drive-image?id=' + encodeURIComponent(id) + '&sz=' + encodeURIComponent(sizeStr);
    }
  }
  return s;
}

function handleArteesImgError(imgEl) {
  if (!imgEl) return;
  var raw = imgEl.getAttribute('data-raw-src') || imgEl.src || '';
  var sz = imgEl.getAttribute('data-img-sz') || 'w480';
  var id = extractDriveFileId(raw);
  var step = imgEl.getAttribute('data-fb-step') || '0';
  if (id && step === '0') {
    imgEl.setAttribute('data-fb-step', '1');
    imgEl.referrerPolicy = 'no-referrer';
    imgEl.src = 'https://lh3.googleusercontent.com/d/' + encodeURIComponent(id) + '=' + sz;
    return;
  }
  if (id && step === '1') {
    imgEl.setAttribute('data-fb-step', '2');
    imgEl.referrerPolicy = 'no-referrer';
    imgEl.src = 'https://drive.google.com/thumbnail?id=' + encodeURIComponent(id) + '&sz=' + sz;
    return;
  }
  imgEl.style.display = 'none';
}

function buildArteesImgTag(rawUrl, altText, sz, extraAttrs) {
  var safeRaw = String(rawUrl || '').replace(/"/g, '&quot;');
  var safeAlt = String(altText || 'Foto').replace(/"/g, '&quot;');
  var sizeStr = sz || 'w480';
  var resolved = resolveArteesImgUrl(rawUrl, sizeStr).replace(/"/g, '&quot;');
  return '<img src="' + resolved + '" data-raw-src="' + safeRaw + '" data-img-sz="' + sizeStr + '" alt="' + safeAlt + '" loading="lazy" decoding="async" onerror="handleArteesImgError(this)"' + (extraAttrs ? ' ' + extraAttrs : '') + '>';
}

// ============================================================================
// INITIALIZATION & SESSION LIFECYCLE
// ============================================================================
var isHandlingSessionExpired = false;

function handleSessionExpired() {
  if (isHandlingSessionExpired) return;
  isHandlingSessionExpired = true;
  appState.token = '';
  appState.user = null;
  localStorage.removeItem('artees_token');
  localStorage.removeItem('artees_user');
  showLoginView();
  showToast('Sesi Anda telah berakhir atau belum login. Silakan login kembali.', 'neutral');
  setTimeout(function() {
    isHandlingSessionExpired = false;
  }, 3000);
}

function __arteesBoot_() {
  updateClock();
  setInterval(updateClock, 1000);
  if (typeof loadAppBrandingLogo === 'function') loadAppBrandingLogo();

  if (appState.token && appState.user) {
    // 0 ms Optimistic Session Restore: langsung masuk appShell tanpa kedip halaman Login
    initAppSession(appState.user);

    if (typeof google !== 'undefined' && google.script && google.script.run) {
      // Verifikasi sesi secara silent di background
      var prevRole = appState.user.role;
      google.script.run
        .withSuccessHandler(function(validUser) {
          if (validUser) {
            appState.user = validUser;
            localStorage.setItem('artees_user', JSON.stringify(validUser));
            if (validUser.role !== prevRole) {
              initAppSession(validUser);
            }
          } else {
            handleSessionExpired();
          }
        })
        .withFailureHandler(function() {
          handleSessionExpired();
        })
        .apiVerifySession(appState.token);
    }
  } else {
    showLoginView();
  }
}
// __arteesBoot_ invoked at bottom after all top-level state initializes

function updateClock() {
  var now = new Date();
  var clockEl = document.getElementById('liveClock');
  if (clockEl) {
    clockEl.innerText = now.toLocaleDateString('id-ID', { 
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' 
    }) + ' ' + now.toLocaleTimeString('id-ID');
  }
}

// ============================================================================
// SAFE BACKEND CALLER (BENTENG ANTI-FREEZE & FAILURE HANDLER)
// ============================================================================
function callBackend(apiName, param, btnToRelease) {
  return new Promise(function(resolve, reject) {
    if (typeof google === 'undefined' || !google.script || !google.script.run) {
      console.warn('Preview Canvas Mode: backend Apps Script tidak terdeteksi.');
      if (btnToRelease) btnToRelease.disabled = false;
      resolve({ success: true, message: 'Simulasi mode lokal berhasil.' });
      return;
    }

    if (btnToRelease) {
      btnToRelease.disabled = true;
      btnToRelease.dataset.origText = btnToRelease.innerHTML;
      btnToRelease.innerHTML = '<span class="spinner"></span> Memproses...';
    }

    var runner = google.script.run
      .withSuccessHandler(function(res) {
        if (btnToRelease) {
          btnToRelease.disabled = false;
          btnToRelease.innerHTML = btnToRelease.dataset.origText || 'Simpan';
        }
        resolve(res);
      })
      .withFailureHandler(function(err) {
        if (btnToRelease) {
          btnToRelease.disabled = false;
          btnToRelease.innerHTML = btnToRelease.dataset.origText || 'Simpan';
        }
        var msg = err.message || err.toString();
        // Intersep error sesi tidak valid agar tidak spamming notifikasi merah
        if (msg.indexOf('Sesi tidak valid') !== -1) {
          handleSessionExpired();
          reject(err);
          return;
        }
        showToast(msg, 'error');
        reject(err);
      });

    if (param !== undefined) {
      runner[apiName](param, appState.token);
    } else {
      runner[apiName](appState.token);
    }
  });
}

// ============================================================================
// AUTHENTICATION LOGIC
// ============================================================================
function toggleLoginPasswordVisibility() {
  var pwdInput = document.getElementById('loginPassword');
  var eyeIcon = document.getElementById('loginEyeIcon');
  if (!pwdInput) return;
  var isHidden = pwdInput.type === 'password';
  pwdInput.type = isHidden ? 'text' : 'password';
  if (eyeIcon) {
    eyeIcon.innerHTML = isHidden
      ? '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>'
      : '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
  }
}

function showLoginErrorBox(msg) {
  var errBox = document.getElementById('loginErrorBox');
  if (!errBox) return;
  if (!msg) {
    errBox.style.display = 'none';
    errBox.textContent = '';
    return;
  }
  errBox.style.display = 'block';
  errBox.innerHTML = '⚠️ ' + msg;
}

function handleLoginSubmit(e) {
  e.preventDefault();
  var usernameInput = document.getElementById('loginUsername');
  var passwordInput = document.getElementById('loginPassword');
  var submitBtn = document.getElementById('btnLoginSubmit');

  var username = usernameInput.value.trim();
  var password = passwordInput.value;
  showLoginErrorBox('');

  if (!username || !password) {
    showLoginErrorBox('Username dan password wajib diisi!');
    showToast('Username dan password wajib diisi!', 'error');
    return;
  }

  submitBtn.disabled = true;
  submitBtn.innerHTML = 'Memeriksa kredensial...';

  google.script.run
    .withSuccessHandler(function(res) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = 'Masuk ke Aplikasi';
      if (res && res.success) {
        showLoginErrorBox('');
        appState.token = res.token;
        appState.user = res.user;
        localStorage.setItem('artees_token', res.token);
        localStorage.setItem('artees_user', JSON.stringify(res.user));
        showToast(res.message, 'success');
        initAppSession(res.user);
      } else {
        var errMsg = (res && res.message) ? res.message : 'Login gagal. Periksa kembali username dan password Anda.';
        showLoginErrorBox(errMsg);
        showToast(errMsg, 'error');
      }
    })
    .withFailureHandler(function(err) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = 'Masuk ke Aplikasi';
      var srvMsg = 'Gagal terhubung ke server: ' + (err && err.message ? err.message : err);
      showLoginErrorBox(srvMsg);
      showToast(srvMsg, 'error');
    })
    .apiLogin(username, password);
}

function handleLogout() {
  if (confirm('Apakah Anda yakin ingin keluar dari sistem?')) {
    callBackend('apiLogout', appState.token).then(function() {
      appState.token = '';
      appState.user = null;
      localStorage.removeItem('artees_token');
      localStorage.removeItem('artees_user');
      showLoginView();
      showToast('Anda telah berhasil keluar.', 'neutral');
    });
  }
}

function showLoginView() {
  if (typeof destroyTeamChatWidget === 'function') destroyTeamChatWidget();
  if (typeof destroyMobileApkShell_ === 'function') destroyMobileApkShell_();
  if (typeof destroyAblyRealtimeClient === 'function') destroyAblyRealtimeClient();
  document.getElementById('loginOverlay').style.display = 'flex';
  document.getElementById('appShell').style.display = 'none';
}

function initAppSession(user) {
  document.getElementById('loginOverlay').style.display = 'none';
  document.getElementById('appShell').style.display = 'flex';

  // Pasang profil pengguna di sidebar
  document.getElementById('navUserName').innerText = user.namaLengkap;
  document.getElementById('navUserRole').innerText = user.role + ' - ' + user.departemen;
  applyUserSidebarAvatar_(user.avatarUrl || '', user.namaLengkap || 'U');

  // Filter menu berdasarkan Role & tentukan tab awal kerja
  var defaultHomeTab = filterNavByRole(user.role) || 'dashboard';
  window.__arteesHomeTab = defaultHomeTab;
  var homeLink = document.getElementById('sidebarHomeLink');
  if (homeLink && typeof TAB_ROUTE_MAP !== 'undefined' && TAB_ROUTE_MAP[defaultHomeTab]) {
    homeLink.setAttribute('href', TAB_ROUTE_MAP[defaultHomeTab]);
  }

  // Muat tab awal sesuai wewenang petugas (atau URL target jika diizinkan)
  var initialTab = defaultHomeTab;
  var curPath = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname : '';
  var pathTab = (curPath && typeof PATH_TAB_MAP !== 'undefined') ? PATH_TAB_MAP[curPath] : '';
  var _reqTab = window.__INITIAL_GAS_TAB__ || pathTab;
  if (_reqTab) {
    var _elT = document.querySelector('.sidebar-nav .nav-item[data-tab="' + _reqTab + '"]');
    if (_elT && _elT.style.display !== 'none') initialTab = _reqTab;
  }
  switchTab(initialTab || 'dashboard', { replaceHistory: true });
  if (typeof loadAppBrandingLogo === 'function') loadAppBrandingLogo();
  if (typeof initTeamChatWidget === 'function') initTeamChatWidget(user);
}

function applyTopAppLogo(logoUrl) {
  var resolvedLogo = logoUrl || '/gas/logo.svg';
  window.ARTEES_SJ_LOGO_URI = resolvedLogo;
  var loginImg = document.getElementById('loginBrandLogoImg');
  if (loginImg) loginImg.src = resolvedLogo;
  var badge = document.getElementById('sidebarLogoBadge');
  var img = document.getElementById('sidebarLogoImg');
  var letter = document.getElementById('sidebarLogoLetter');
  var prev = document.getElementById('settingsLogoPreview');
  if (img && letter) {
    if (logoUrl) {
      img.src = logoUrl;
      img.style.display = 'block';
      letter.style.display = 'none';
      if (badge) badge.style.background = '#ffffff';
    } else {
      img.src = '/gas/logo.svg';
      img.style.display = 'block';
      letter.style.display = 'none';
      if (badge) badge.style.background = '#ffffff';
    }
  }
  if (prev) {
    prev.innerHTML = logoUrl
      ? '<img src="' + logoUrl + '" style="max-height:64px;max-width:180px;object-fit:contain;border-radius:8px;">'
      : '<span style="font-size:16px;font-weight:900;color:#4f46e5;">A — Default</span>';
  }
}

function applyUserSidebarAvatar_(avatarUrl, displayName) {
  var el = document.getElementById('navUserAvatar');
  if (!el) return;
  var initial = String(displayName || 'U').trim().charAt(0).toUpperCase() || 'U';
  if (avatarUrl) {
    el.style.overflow = 'hidden';
    el.style.padding = '0';
    el.innerHTML = '<img src="' + escExcelHtml_(avatarUrl) + '" alt="' + escExcelHtml_(initial) + '" style="width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;" onerror="var p=this.parentNode;if(p){p.innerText=\'' + initial.replace(/'/g, '') + '\';}">';
  } else {
    el.innerHTML = '';
    el.innerText = initial;
  }
}

function getBusinessProfileConfig_() {
  var def = {
    namaUsaha: 'ARTEES SUBLIME PRINTING',
    tagline: 'Custom Jersey & Sublimation',
    whatsapp: '0819-0220-0744',
    alamat: 'RUKO B, Jl. Nagrog No.30, RT.03/RW.02, Kel. Pasirwangi, Kec. Ujung Berung, Kota Bandung, Jawa Barat 40618',
    bankName: 'Bank BCA',
    bankAccount: '2832989089',
    bankHolder: 'Fitria Noviani',
    termsPelanggan: 'Pembayaran DP minimal 50% sebelum produksi dimulai. Pelunasan wajib dilakukan sebelum pengiriman barang.',
    termsJahit: 'Pembayaran upah jahit mingguan dihitung berdasarkan akumulasi global per model dari seluruh Surat Jalan yang telah diterima dan lolos verifikasi bagian Packing.'
  };
  var saved = window.cachedBusinessProfile;
  if (saved && typeof saved === 'object') {
    Object.keys(def).forEach(function(k) {
      if (saved[k] && String(saved[k]).trim()) def[k] = String(saved[k]).trim();
    });
  }
  return def;
}

function applyTopAppSignature(signatureUrl) {
  var prev = document.getElementById('settingsSignaturePreview');
  if (prev) {
    prev.innerHTML = signatureUrl
      ? '<img src="' + escExcelHtml_(signatureUrl) + '" style="max-height:64px;max-width:180px;object-fit:contain;border-radius:8px;">'
      : '<span style="font-size:12px;color:var(--text-muted);font-weight:600;">Belum ada tanda tangan / stempel</span>';
  }
}

function loadAppBrandingLogo() {
  callBackend('apiGetAppBranding').then(function(res) {
    if (!res) return;
    if (res.logoUrl !== undefined) {
      window.cachedAppLogoUrl = res.logoUrl || '';
      applyTopAppLogo(window.cachedAppLogoUrl);
    }
    if (res.signatureUrl !== undefined) {
      window.cachedSignatureUrl = res.signatureUrl || '';
      applyTopAppSignature(window.cachedSignatureUrl);
    }
    if (res.businessProfile && typeof res.businessProfile === 'object') {
      window.cachedBusinessProfile = res.businessProfile;
    }
    if (res.roleAvatars && typeof res.roleAvatars === 'object') {
      window.cachedRoleAvatars = res.roleAvatars;
      if (appState && appState.user && appState.user.userId) {
        var curAv = res.roleAvatars[appState.user.userId] || '';
        appState.user.avatarUrl = curAv;
        applyUserSidebarAvatar_(curAv, appState.user.namaLengkap || 'U');
      }
    }
  }).catch(function() {});
}

function filterNavByRole(role) {
  var r = (role || '').toUpperCase();
  var isOwner = (r === 'OWNER' || r === 'SUPERADMIN');
  var isAdmin = (r === 'ADMIN' || r === 'ADMIN_OPERASIONAL' || r === 'ADMIN_ORDER' || r === 'OPERASIONAL');
  var isSublim = (r === 'SUBLIM' || r === 'OPERATOR_SUBLIM');
  var isCutting = (r === 'CUTTING' || r === 'OPERATOR_CUTTING');
  var isQC = (r === 'QC' || r === 'PETUGAS_QC' || r === 'PRESS');
  var isPacking = (r === 'PACKING' || r === 'PETUGAS_PACKING' || r === 'PENGIRIMAN');

  var allowedTabs = [];
  var initialTab = 'dashboard';

  if (isOwner) {
    allowedTabs = ['dashboard', 'orderOnline', 'orderOffline', 'orderMakloon', 'customers', 'pricelist', 'worksheet', 'suratJalan', 'cutting', 'inventory', 'purchasing', 'finance', 'invoices', 'hpp', 'hrd', 'rejectReport', 'report', 'activityLog', 'settings'];
    initialTab = 'dashboard';
  } else if (isAdmin) {
    // Admin Operasional: Tampilan & akses penuh sama seperti Owner kecuali HPP Rahasia
    allowedTabs = ['dashboard', 'orderOnline', 'orderOffline', 'orderMakloon', 'customers', 'pricelist', 'worksheet', 'suratJalan', 'cutting', 'inventory', 'purchasing', 'finance', 'invoices', 'hrd', 'rejectReport', 'report', 'activityLog'];
    initialTab = 'dashboard';
  } else if (isSublim) {
    // Operator Sublim: Lembar kerja produksi (status ON/OFF sublim), Order Makloon & pantau Laporan Reject
    allowedTabs = ['orderMakloon', 'worksheet', 'rejectReport'];
    initialTab = 'worksheet';
  } else if (isCutting) {
    // Operator Cutting: Catat pengeluaran stok kain fisik (Kg), Order Makloon, Lembar Kerja & pantau Laporan Reject
    allowedTabs = ['orderMakloon', 'worksheet', 'cutting', 'rejectReport'];
    initialTab = 'cutting';
  } else if (isQC) {
    // Petugas QC Press: Lembar kerja, Order Makloon, Surat Jalan Konveksi & pantau Laporan Reject
    allowedTabs = ['orderMakloon', 'worksheet', 'suratJalan', 'rejectReport'];
    initialTab = 'worksheet';
  } else if (isPacking) {
    // Packing & Kirim: Lembar kerja, Surat Jalan Konveksi & pantau Laporan Reject
    allowedTabs = ['worksheet', 'suratJalan', 'rejectReport'];
    initialTab = 'worksheet';
  } else {
    allowedTabs = ['dashboard', 'orderOnline', 'orderOffline', 'worksheet', 'rejectReport'];
    initialTab = 'dashboard';
  }

  // Iterasi semua link navigasi dan sembunyikan yang tidak diizinkan (zero clutter)
  var navLinks = document.querySelectorAll('.sidebar-nav .nav-item');
  var visibleBySection = {
    secMenuUtama: 0,
    secProduksi: 0,
    secKeuangan: 0,
    secLaporan: 0
  };

  navLinks.forEach(function(item) {
    var tab = item.dataset.tab;
    if (allowedTabs.indexOf(tab) !== -1) {
      item.style.display = 'flex';
      if (['dashboard', 'orderOnline', 'orderOffline', 'orderMakloon', 'customers', 'pricelist'].indexOf(tab) !== -1) visibleBySection.secMenuUtama++;
      if (['worksheet', 'suratJalan', 'cutting', 'inventory', 'purchasing'].indexOf(tab) !== -1) visibleBySection.secProduksi++;
      if (['finance', 'invoices', 'hpp', 'hrd'].indexOf(tab) !== -1) visibleBySection.secKeuangan++;
      if (['rejectReport', 'report', 'activityLog', 'settings'].indexOf(tab) !== -1) visibleBySection.secLaporan++;
    } else {
      item.style.display = 'none';
    }
  });

  // Tampilkan/sembunyikan judul seksi secara dinamis
  var secTitles = ['secMenuUtama', 'secProduksi', 'secKeuangan', 'secLaporan'];
  secTitles.forEach(function(secId) {
    var secEl = document.getElementById(secId);
    if (secEl) {
      secEl.style.display = (visibleBySection[secId] > 0) ? 'block' : 'none';
    }
  });

  window.__arteesAllowedTabs = allowedTabs.slice();
  if (typeof renderMobileBottomNav_ === 'function') {
    renderMobileBottomNav_(allowedTabs, appState.currentTab || initialTab);
  }
  if (typeof initRealtimeSyncWatcher === 'function') {
    initRealtimeSyncWatcher();
  }
  return initialTab;
}

function getStagePermissions() {
  var r = (appState.user && appState.user.role ? appState.user.role : '').toUpperCase();
  var isAdminOrOwner = (r === 'OWNER' || r === 'ADMIN' || r === 'SUPERADMIN' || r === 'ADMIN_OPERASIONAL');
  return {
    canSeeFinance: isAdminOrOwner,
    canCutting: isAdminOrOwner || r === 'CUTTING' || r === 'OPERATOR_CUTTING',
    canSublim: isAdminOrOwner || r === 'SUBLIM' || r === 'OPERATOR_SUBLIM',
    canQc: isAdminOrOwner || r === 'QC' || r === 'PETUGAS_QC' || r === 'PRESS',
    canPacking: isAdminOrOwner || r === 'PACKING' || r === 'PETUGAS_PACKING' || r === 'PENGIRIMAN'
  };
}

// ============================================================================
// SINGLE PAGE APPLICATION (SPA) TAB ROUTER & BROWSER URL SYNC
// ============================================================================
var TAB_ROUTE_MAP = {
  dashboard: '/dashboard',
  orderOnline: '/orders/online',
  orderOffline: '/orders/offline',
  orderMakloon: '/orders/makloon',
  customers: '/customers',
  pricelist: '/pricelist',
  worksheet: '/worksheet',
  suratJalan: '/surat-jalan',
  cutting: '/cutting',
  inventory: '/inventory',
  purchasing: '/purchasing',
  finance: '/finance',
  invoices: '/invoices',
  hpp: '/hpp',
  hrd: '/hrd',
  rejectReport: '/reject',
  report: '/report',
  activityLog: '/activity-log',
  settings: '/settings'
};

var PATH_TAB_MAP = {};
Object.keys(TAB_ROUTE_MAP).forEach(function(k) {
  PATH_TAB_MAP[TAB_ROUTE_MAP[k]] = k;
});

function isGasIframeEnvironment() {
  if (typeof window !== 'undefined' && window.__ARTEES_NEXT_SHIM__) return false;
  return Boolean(typeof google !== 'undefined' && google.script && google.script.run);
}

function getAllowedTabOrFallback(tabId) {
  var homeTab = window.__arteesHomeTab || 'dashboard';
  var el = document.querySelector('.sidebar-nav .nav-item[data-tab="' + tabId + '"]');
  if (el && el.style.display !== 'none') return tabId;
  return homeTab;
}

function navigateTab(e, tabId) {
  if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1)) {
    return true;
  }
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  switchTab(tabId);
  return false;
}

function navigateHome(e) {
  if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1)) {
    return true;
  }
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  var homeTab = window.__arteesHomeTab || 'dashboard';
  var dashEl = document.querySelector('.sidebar-nav .nav-item[data-tab="dashboard"]');
  if (dashEl && dashEl.style.display !== 'none') homeTab = 'dashboard';
  switchTab(homeTab);
  return false;
}

function syncBrowserUrlForTab(tabId, pageTitle, opts) {
  if (isGasIframeEnvironment()) return;
  if (!window.history || !window.history.pushState || !window.location) return;
  if (opts && opts.skipHistory) return;
  var targetPath = TAB_ROUTE_MAP[tabId];
  if (!targetPath) return;
  var cleanTitle = pageTitle ? (pageTitle + ' | ARTEES SYSTEM') : 'Lembar Kerja Produksi | ARTEES SYSTEM';
  document.title = cleanTitle;
  if (window.location.pathname !== targetPath) {
    if (opts && opts.replaceHistory) {
      window.history.replaceState({ tabId: tabId }, cleanTitle, targetPath);
    } else {
      window.history.pushState({ tabId: tabId }, cleanTitle, targetPath);
    }
  }
}

if (typeof window !== 'undefined' && !window.__arteesPopstateBound) {
  window.__arteesPopstateBound = true;
  window.addEventListener('popstate', function(ev) {
    if (isGasIframeEnvironment() || !appState.token || !appState.user) return;
    var path = (window.location && window.location.pathname) ? window.location.pathname : '/';
    var targetTab = (ev.state && ev.state.tabId) || PATH_TAB_MAP[path] || (window.__arteesHomeTab || 'dashboard');
    var resolvedTab = getAllowedTabOrFallback(targetTab);
    switchTab(resolvedTab, { skipHistory: resolvedTab === targetTab, replaceHistory: resolvedTab !== targetTab });
  });
}

function switchTab(tabId, opts) {
  appState.currentTab = tabId;

  // Update Nav Active State
  var navLinks = document.querySelectorAll('.nav-item');
  navLinks.forEach(function(item) {
    if (item.dataset.tab === tabId) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Ganti judul halaman di Topbar (untuk Lembar Kerja disembunyikan karena sudah ada header khusus)
  var titleMap = {
    'dashboard': 'Dashboard & Ringkasan Bisnis',
    'orderOnline': 'Order Management – Online (Marketplace)',
    'orderOffline': 'Order Management – Offline (Direct & Komunitas)',
    'orderMakloon': 'Order Makloon – Sublim (Print & Press)',
    'customers': 'Data Pelanggan (CRM & Repeat Order)',
    'pricelist': 'Master Pricelist Harga Jual (Online & Offline)',
    'worksheet': '',
    'suratJalan': 'Surat Jalan Konveksi & Invoice Jahit',
    'cutting': 'Cutting Bahan & Stok Kain (Kg)',
    'inventory': 'Manajemen Persediaan & Bahan Baku',
    'purchasing': 'Purchasing & Pembelian Supplier',
    'finance': 'Keuangan, Arus Kas & Piutang',
    'invoices': 'Pusat Invoice & Tagihan Terpadu',
    'hpp': 'Konfigurasi HPP Rahasia Produk',
    'hrd': 'HRD, Presensi & Penggajian Karyawan',
    'rejectReport': 'Laporan Reject & Kerugian Produksi',
    'report': 'Laporan Bisnis & Rekapitulasi',
    'activityLog': 'Audit Trail & Rekam Jejak Sistem',
    'settings': 'Pengaturan Sistem & Database'
  };
  var titleEl = document.getElementById('currentViewTitle');
  if (titleEl) {
    titleEl.innerText = (tabId === 'worksheet') ? '' : (titleMap[tabId] || 'Artees Management');
    if (titleEl.parentElement) {
      titleEl.parentElement.style.display = (tabId === 'worksheet') ? 'none' : 'block';
    }
  }

  syncBrowserUrlForTab(tabId, titleMap[tabId], opts);
  if (typeof syncMobileBottomNavActive_ === 'function') {
    syncMobileBottomNavActive_(tabId);
  }

  // Tutup sidebar di tampilan mobile jika terbuka
  closeMobileSidebar();

  // Render view konten
  renderActiveView(tabId);
}

function renderActiveView(tabId) {
  var container = document.getElementById('viewContainer');

  switch (tabId) {
    case 'dashboard':
      loadDashboardView(container);
      break;
    case 'orderOnline':
      loadOrdersView(container, 'Online');
      break;
    case 'orderOffline':
      loadOrdersView(container, 'Offline');
      break;
    case 'orderMakloon':
      loadOrdersView(container, 'Makloon');
      break;
    case 'customers':
      loadCustomersView(container);
      break;
    case 'pricelist':
      loadPricelistView(container);
      break;
    case 'worksheet':
      loadProductionWorksheetView(container);
      break;
    case 'suratJalan':
      loadSuratJalanView(container);
      break;
    case 'cutting':
      loadCuttingView(container);
      break;
    case 'inventory':
      loadInventoryView(container);
      break;
    case 'purchasing':
      loadPurchasingView(container);
      break;
    case 'finance':
      loadFinanceView(container);
      break;
    case 'invoices':
      loadInvoicesHubView(container);
      break;
    case 'hpp':
      loadHPPView(container);
      break;
    case 'hrd':
      loadHRDView(container);
      break;
    case 'rejectReport':
      loadRejectReportView(container);
      break;
    case 'report':
      loadReportView(container);
      break;
    case 'activityLog':
      loadActivityLogView(container);
      break;
    case 'settings':
      loadSettingsView(container);
      break;
    default:
      container.innerHTML = '<div class="content-card"><div class="card-header"><h3>Memuat modul...</h3></div></div>';
  }
}

// ============================================================================
// LAPORAN REJECT HUMAN ERROR PER BAGIAN & REKAP MINGGUAN
// ============================================================================
window.rejectFilterState = window.rejectFilterState || { periode: 'all', bagian: 'all', search: '', tab: 'detail', chartMetric: 'lembar', page: 1, pageSize: 25 };

function onRejectPeriodeChange(val) {
  window.rejectFilterState.periode = val || 'all';
  window.rejectFilterState.page = 1;
  loadRejectReportView(document.getElementById('viewContainer'));
}

function onRejectFilterChange(key, val) {
  window.rejectFilterState[key] = val;
  window.rejectFilterState.page = 1;
  renderRejectTablesFromCache();
}

function switchRejectSubTab(tab) {
  window.rejectFilterState.tab = tab;
  window.rejectFilterState.page = 1;
  renderRejectTablesFromCache();
}

function switchRejectChartMetric(metric) {
  window.rejectFilterState.chartMetric = metric;
  if (window.cachedRejectDashboard) renderRejectKPIAndCharts(window.cachedRejectDashboard);
}

function escExcelHtml_(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadProfessionalExcelReport(cfg) {
  var headers = cfg.headers || [];
  var rows = cfg.rows || [];
  var colTypes = cfg.colTypes || [];
  var summary = cfg.summary || [];
  var colCount = Math.max(1, headers.length);
  var nowStr = new Date().toLocaleString('id-ID');

  var summaryHtml = '';
  if (summary.length > 0) {
    summaryHtml = '<tr><td colspan="' + colCount + '" style="padding:6px 0 12px 0;border:none;">' +
      '<table style="width:100%;border-collapse:collapse;"><tr>' +
      summary.map(function(s) {
        return '<td style="background:' + (s.bg || '#f8fafc') + ';border:1px solid #cbd5e1;padding:8px 12px;text-align:left;">' +
          '<div style="font-size:10px;color:#64748b;font-weight:bold;text-transform:uppercase;">' + escExcelHtml_(s.label) + '</div>' +
          '<div style="font-size:14px;font-weight:bold;color:' + (s.color || '#0f172a') + ';margin-top:2px;">' + escExcelHtml_(s.value) + '</div>' +
        '</td>';
      }).join('') +
      '</tr></table></td></tr>';
  }

  var theadHtml = '<tr>' + headers.map(function(h) {
    return '<th style="background:#312e81;color:#ffffff;font-weight:bold;font-size:11px;padding:8px 10px;border:1px solid #1e1b4b;text-align:center;white-space:nowrap;">' + escExcelHtml_(h) + '</th>';
  }).join('') + '</tr>';

  var tbodyHtml = rows.map(function(row, idx) {
    var bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
    return '<tr>' + row.map(function(cell, cIdx) {
      var t = colTypes[cIdx] || 'text';
      var isNum = (t === 'currency' || t === 'number');
      var numVal = isNum ? (parseFloat(cell) || 0) : cell;
      var style = 'padding:6px 9px;border:1px solid #cbd5e1;font-size:11px;background:' + bg + ';vertical-align:middle;';
      if (t === 'currency') {
        style += 'text-align:right;mso-number-format:"#,##0";font-weight:bold;';
      } else if (t === 'number') {
        style += 'text-align:right;mso-number-format:"#,##0";';
      } else if (t === 'center') {
        style += 'text-align:center;mso-number-format:"\\@";';
      } else {
        style += 'text-align:left;mso-number-format:"\\@";';
      }
      if (t === 'badge') {
        var cStr = String(cell || '').toLowerCase();
        if (cStr.indexOf('masuk') !== -1 || cStr.indexOf('lunas') !== -1) style += 'color:#15803d;font-weight:bold;text-align:center;';
        else if (cStr.indexOf('keluar') !== -1 || cStr.indexOf('alpha') !== -1 || cStr.indexOf('reject') !== -1) style += 'color:#dc2626;font-weight:bold;text-align:center;';
        else style += 'text-align:center;font-weight:bold;';
      }
      return '<td style="' + style + '">' + escExcelHtml_(isNum ? numVal : cell) + '</td>';
    }).join('') + '</tr>';
  }).join('');

  var tfootHtml = '';
  if (cfg.totalRow && cfg.totalRow.length > 0) {
    tfootHtml = '<tr>' + cfg.totalRow.map(function(cell, cIdx) {
      var t = colTypes[cIdx] || 'text';
      var isNum = (t === 'currency' || t === 'number') && cell !== '' && cell !== null && cell !== undefined;
      var style = 'padding:8px 9px;border:1px solid #94a3b8;border-top:2px solid #312e81;background:#eef2ff;font-weight:bold;font-size:11px;color:#1e1b4b;';
      if (isNum) style += 'text-align:right;mso-number-format:"#,##0";';
      else style += 'text-align:left;';
      return '<td style="' + style + '">' + escExcelHtml_(cell === null || cell === undefined ? '' : cell) + '</td>';
    }).join('') + '</tr>';
  }

  var html =
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">' +
    '<head><meta charset="UTF-8">' +
    '<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>' + escExcelHtml_(cfg.sheetName || 'Laporan') + '</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->' +
    '<style>body{font-family:Calibri,Arial,sans-serif;}</style></head><body>' +
    '<table style="border-collapse:collapse;width:100%;">' +
      '<tr><td colspan="' + colCount + '" style="font-size:16px;font-weight:bold;color:#1e1b4b;padding:4px 0;border:none;">' + escExcelHtml_(cfg.title || 'LAPORAN ARTEES SYSTEM') + '</td></tr>' +
      '<tr><td colspan="' + colCount + '" style="font-size:11px;color:#475569;padding:0 0 8px 0;border-bottom:2px solid #4f46e5;">' +
        escExcelHtml_(cfg.subtitle || '') + ' &nbsp;|&nbsp; Dicetak: ' + escExcelHtml_(nowStr) +
      '</td></tr>' +
      summaryHtml +
      theadHtml + tbodyHtml + tfootHtml +
    '</table></body></html>';

  var blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = (cfg.filename || 'Laporan_Artees') + '.xls';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportRejectCsv() {
  var res = window.cachedRejectDashboard;
  if (!res || !res.list || res.list.length === 0) {
    showToast('Belum ada data reject untuk diexport.', 'warning');
    return;
  }
  var totLembar = 0, totRugi = 0;
  var rows = res.list.map(function(r, idx) {
    var lmb = parseFloat(r.jumlahLembar) || 0;
    var rugi = parseFloat(r.totalKerugian) || 0;
    totLembar += lmb;
    totRugi += rugi;
    return [idx + 1, r.tanggal, r.bagian, r.namaOperator, r.noOrder, r.bahan, lmb, parseFloat(r.hargaPerLembar) || 0, rugi, r.penyebab, r.statusTindakan, r.dicatatOleh];
  });
  downloadProfessionalExcelReport({
    filename: 'Laporan_Reject_Artees_' + (new Date().toISOString().slice(0, 10)),
    sheetName: 'Laporan Reject',
    title: 'LAPORAN REJECT & KERUGIAN PRODUKSI — ARTEES SYSTEM',
    subtitle: 'Total Kasus: ' + rows.length + ' Kejadian',
    summary: [
      { label: 'Total Kejadian Reject', value: rows.length + ' Kasus' },
      { label: 'Total Lembar / PCS Reject', value: totLembar.toLocaleString('id-ID') + ' Lembar' },
      { label: 'Total Estimasi Kerugian', value: 'Rp ' + Math.round(totRugi).toLocaleString('id-ID'), color: '#dc2626', bg: '#fef2f2' }
    ],
    headers: ['No', 'Tanggal', 'Bagian', 'Nama Operator', 'No. Order', 'Bahan / Kain', 'Jml Lembar', 'Harga/Lembar (Rp)', 'Total Kerugian (Rp)', 'Penyebab', 'Status Tindakan', 'Dicatat Oleh'],
    colTypes: ['number', 'center', 'text', 'text', 'center', 'text', 'number', 'currency', 'currency', 'text', 'badge', 'text'],
    rows: rows,
    totalRow: ['', 'TOTAL', '', '', '', '', totLembar, '', Math.round(totRugi), '', '', '']
  });
}

function loadRejectReportView(container, silent) {
  if (!container) return Promise.resolve();
  var canManageReject = getStagePermissions().canSeeFinance;
  var isSilent = !!(silent && document.getElementById('rejectTableBox'));

  var st = window.rejectFilterState || { periode: 'all', bagian: 'all', search: '', tab: 'detail', chartMetric: 'lembar' };
  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:12px;">' +
        '<div>' +
          '<h3 style="margin:0;">⚠️ Laporan Reject &amp; Kerugian Human Error</h3>' +
          '<p style="margin:4px 0 0;font-size:12px;color:var(--text-muted);">Pantau reject per bagian, perbandingan minggu ini vs minggu sebelumnya, dan akumulasi kerugian bahan.</p>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<select class="select-control" onchange="onRejectPeriodeChange(this.value)" style="min-width:140px;">' +
            '<option value="all"' + (st.periode === 'all' ? ' selected' : '') + '>Semua Periode</option>' +
            '<option value="thisWeek"' + (st.periode === 'thisWeek' ? ' selected' : '') + '>Minggu Ini</option>' +
            '<option value="lastWeek"' + (st.periode === 'lastWeek' ? ' selected' : '') + '>Minggu Lalu</option>' +
            '<option value="30d"' + (st.periode === '30d' ? ' selected' : '') + '>30 Hari Terakhir</option>' +
            '<option value="90d"' + (st.periode === '90d' ? ' selected' : '') + '>90 Hari Terakhir</option>' +
          '</select>' +
          '<select id="rejBagianFilter" class="select-control" onchange="onRejectFilterChange(\'bagian\', this.value)" style="min-width:145px;">' +
            '<option value="all">Semua Bagian</option>' +
            '<option value="Desain / Layout"' + (st.bagian === 'Desain / Layout' ? ' selected' : '') + '>Desain / Layout</option>' +
            '<option value="Printing / Sublim"' + (st.bagian === 'Printing / Sublim' ? ' selected' : '') + '>Printing / Sublim</option>' +
            '<option value="Press"' + (st.bagian === 'Press' ? ' selected' : '') + '>Press</option>' +
            '<option value="Cutting"' + (st.bagian === 'Cutting' ? ' selected' : '') + '>Cutting</option>' +
            '<option value="QC"' + (st.bagian === 'QC' ? ' selected' : '') + '>QC</option>' +
            '<option value="Jahit / Konveksi"' + (st.bagian === 'Jahit / Konveksi' ? ' selected' : '') + '>Jahit / Konveksi</option>' +
            '<option value="Packing"' + (st.bagian === 'Packing' ? ' selected' : '') + '>Packing</option>' +
          '</select>' +
          '<input type="text" class="input-control" placeholder="Cari nama / bahan / order..." value="' + (st.search || '').replace(/"/g, '&quot;') + '" oninput="onRejectFilterChange(\'search\', this.value)" style="width:185px;">' +
          '<button type="button" class="btn btn-secondary" onclick="loadRejectReportView(document.getElementById(\'viewContainer\'))" style="color:var(--primary);font-weight:700;">Muat Ulang Data ↺</button>' +
          (canManageReject ? '<button class="btn btn-secondary" onclick="exportRejectCsv()">📥 Export Excel</button>' : '') +
          (canManageReject ? '<button class="btn btn-primary" onclick="openRejectModal()">+ Catat Laporan Reject</button>' : '<span class="status-pill neutral" style="font-size:11px;">👁️ Mode Pantau (View Only)</span>') +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div id="rejectKpiGrid" class="metrics-grid" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat data reject...</div></div>' +
    '</div>' +
    '<div id="rejectChartsGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px;"></div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="padding-bottom:12px;flex-wrap:wrap;gap:10px;">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button id="rejTabDetail" class="btn btn-sm" onclick="switchRejectSubTab(\'detail\')">📋 Catatan Reject</button>' +
          '<button id="rejTabWeekly" class="btn btn-sm" onclick="switchRejectSubTab(\'weekly\')">📅 Rekap Mingguan</button>' +
          '<button id="rejTabOperator" class="btn btn-sm" onclick="switchRejectSubTab(\'operator\')">👤 Rekap per Operator</button>' +
        '</div>' +
        '<span id="rejectCountInfo" style="font-size:11px;color:var(--text-muted);"></span>' +
      '</div>' +
      '<div class="table-responsive" id="rejectTableBox">' +
        '<p style="padding:24px;color:var(--text-muted);">Memuat catatan reject...</p>' +
      '</div>' +
    '</div>';
  }

  return callBackend('apiGetRejectDashboard', { periode: st.periode }).then(function(res) {
    if (!res) return;
    window.cachedRejectDashboard = res;
    renderRejectKPIAndCharts(res);
    renderRejectTablesFromCache();
  });
}

function renderRejectKPIAndCharts(res) {
  var k = res.kpi || {};
  var kpiGrid = document.getElementById('rejectKpiGrid');
  var chartsGrid = document.getElementById('rejectChartsGrid');
  var st = window.rejectFilterState || { chartMetric: 'lembar' };

  function makeDiffBadge(pct, prevLabel) {
    if (pct === 0) return '<span class="badge-trend" style="background:#f1f5f9;color:#475569;">Sama vs ' + prevLabel + '</span>';
    if (pct < 0) return '<span class="badge-trend" style="background:#dcfce7;color:#15803d;">↓ Turun ' + Math.abs(pct) + '%</span>';
    return '<span class="badge-trend" style="background:#fee2e2;color:#dc2626;">↑ Naik ' + pct + '%</span>';
  }

  if (kpiGrid) {
    var topB = k.topBagian;
    kpiGrid.innerHTML =
      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box red">📄</div>' +
          makeDiffBadge(k.diffLembarPct || 0, 'Minggu Lalu') +
        '</div>' +
        '<div class="metric-title">Reject Minggu Ini</div>' +
        '<div class="metric-value" style="color:#dc2626;">' + (k.thisWeekLembar || 0) + ' <span style="font-size:14px;font-weight:600;">Lembar</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Minggu lalu: <strong>' + (k.lastWeekLembar || 0) + ' Lembar</strong> (' + (res.lastWeekRange || '') + ')</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box orange">💸</div>' +
          makeDiffBadge(k.diffKerugianPct || 0, 'Minggu Lalu') +
        '</div>' +
        '<div class="metric-title">Kerugian Minggu Ini</div>' +
        '<div class="metric-value" style="color:#ea580c;">Rp ' + (k.thisWeekKerugian || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Minggu lalu: <strong>Rp ' + (k.lastWeekKerugian || 0).toLocaleString('id-ID') + '</strong></div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple">🏭</div>' +
          '<span class="badge-trend" style="background:#ede9fe;color:#6d28d9;">' + (topB ? topB.pct + '%' : '0%') + '</span>' +
        '</div>' +
        '<div class="metric-title">Bagian Terbanyak Reject</div>' +
        '<div class="metric-value" style="font-size:18px;line-height:1.3;">' + (topB ? topB.bagian : 'Belum ada data') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + (topB ? (topB.totalLembar + ' Lembar • Rp ' + topB.totalKerugian.toLocaleString('id-ID')) : '0 kasus pada periode ini') + '</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box green">📊</div>' +
          '<span class="badge-trend">' + (k.periodLembar || 0) + ' Lembar</span>' +
        '</div>' +
        '<div class="metric-title">Total Akumulasi (Periode)</div>' +
        '<div class="metric-value">Rp ' + (k.periodKerugian || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Total kerugian human error terfilter</div>' +
      '</div>';
  }

  if (chartsGrid) {
    // Chart 1: Minggu Ini vs Minggu Sebelumnya (Grouped Paired Bar Chart Sen-Min)
    var cmp = res.dailyCompare || [];
    var isRpMode = st.chartMetric === 'rp';
    var maxVal = 1;
    cmp.forEach(function(d) {
      var v1 = isRpMode ? d.thisWeekRp : d.thisWeekLembar;
      var v2 = isRpMode ? d.lastWeekRp : d.lastWeekLembar;
      if (v1 > maxVal) maxVal = v1;
      if (v2 > maxVal) maxVal = v2;
    });

    var w = 480, h = 165, padL = 20, padR = 16, padT = 18, padB = 28;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var slotW = plotW / 7;
    var barW = Math.min(20, slotW * 0.34);

    var barsSvg = cmp.map(function(d, idx) {
      var vThis = isRpMode ? d.thisWeekRp : d.thisWeekLembar;
      var vLast = isRpMode ? d.lastWeekRp : d.lastWeekLembar;
      var hThis = Math.round((vThis / maxVal) * plotH);
      var hLast = Math.round((vLast / maxVal) * plotH);
      var cx = padL + slotW * idx + slotW / 2;
      var xLast = cx - barW - 2;
      var xThis = cx + 2;
      var yLast = padT + plotH - hLast;
      var yThis = padT + plotH - hThis;
      var lblLast = isRpMode ? ('Rp ' + vLast.toLocaleString('id-ID')) : (vLast + ' Lbr');
      var lblThis = isRpMode ? ('Rp ' + vThis.toLocaleString('id-ID')) : (vThis + ' Lbr');

      return '<rect x="' + xLast + '" y="' + yLast + '" width="' + barW + '" height="' + Math.max(2, hLast) + '" rx="3" fill="#cbd5e1"><title>' + d.dayLabel + ' Minggu Lalu: ' + lblLast + '</title></rect>' +
             '<rect x="' + xThis + '" y="' + yThis + '" width="' + barW + '" height="' + Math.max(2, hThis) + '" rx="3" fill="#ef4444"><title>' + d.dayLabel + ' Minggu Ini: ' + lblThis + '</title></rect>' +
             '<text x="' + cx + '" y="' + (h - 7) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#475569">' + d.dayLabel + '</text>';
    }).join('');

    var compareChartHtml =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
        '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1"/>' +
        barsSvg +
      '</svg>' +
      '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-top:4px;flex-wrap:wrap;gap:6px;">' +
        '<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#ef4444;margin-right:4px;"></span><strong>Minggu Ini</strong> (' + (res.thisWeekRange || '') + ')</span>' +
        '<span><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#cbd5e1;margin-right:4px;"></span><strong>Minggu Lalu</strong> (' + (res.lastWeekRange || '') + ')</span>' +
      '</div>';

    // Chart 2: Komposisi Reject per Bagian
    var bags = res.byBagian || [];
    var maxBag = bags.length > 0 ? Math.max(1, bags[0].totalLembar || 1) : 1;
    var bagHtml = bags.length === 0
      ? '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada catatan reject pada periode ini.</p>'
      : bags.map(function(b) {
          var pct = Math.min(100, Math.round((b.totalLembar / maxBag) * 100));
          return '<div style="margin-bottom:10px;">' +
            '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">' +
              '<strong>' + b.bagian + ' <small style="color:var(--text-muted);font-weight:400;">(' + b.kasusCount + ' kasus)</small></strong>' +
              '<span style="font-size:11px;"><strong style="color:#dc2626;">' + b.totalLembar + ' Lbr</strong> • Rp ' + b.totalKerugian.toLocaleString('id-ID') + ' (' + b.pct + '%)</span>' +
            '</div>' +
            '<div style="height:8px;background:#f1f5f9;border-radius:999px;overflow:hidden;">' +
              '<div style="width:' + pct + '%;height:100%;background:linear-gradient(90deg,#f97316,#ef4444);border-radius:999px;"></div>' +
            '</div>' +
          '</div>';
        }).join('');

    chartsGrid.innerHTML =
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;">' +
          '<h4 style="margin:0;font-size:14px;">📊 Minggu Ini vs Minggu Sebelumnya</h4>' +
          '<div style="display:flex;gap:4px;">' +
            '<button class="btn btn-sm ' + (!isRpMode ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;padding:3px 8px;" onclick="switchRejectChartMetric(\'lembar\')">Lembar</button>' +
            '<button class="btn btn-sm ' + (isRpMode ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;padding:3px 8px;" onclick="switchRejectChartMetric(\'rp\')">Kerugian (Rp)</button>' +
          '</div>' +
        '</div>' +
        compareChartHtml +
      '</div>' +
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;">🏭 Reject per Bagian / Divisi</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Urut Tertinggi</span>' +
        '</div>' +
        '<div style="max-height:185px;overflow-y:auto;padding-right:4px;">' + bagHtml + '</div>' +
      '</div>';
  }
}

function renderRejectTablesFromCache() {
  var res = window.cachedRejectDashboard;
  var box = document.getElementById('rejectTableBox');
  var countInfo = document.getElementById('rejectCountInfo');
  if (!res || !box) return;

  var st = window.rejectFilterState || { tab: 'detail', bagian: 'all', search: '' };
  var q = (st.search || '').toLowerCase().trim();

  var b1 = document.getElementById('rejTabDetail');
  var b2 = document.getElementById('rejTabWeekly');
  var b3 = document.getElementById('rejTabOperator');
  if (b1) b1.className = 'btn btn-sm ' + (st.tab === 'detail' ? 'btn-primary' : 'btn-secondary');
  if (b2) b2.className = 'btn btn-sm ' + (st.tab === 'weekly' ? 'btn-primary' : 'btn-secondary');
  if (b3) b3.className = 'btn btn-sm ' + (st.tab === 'operator' ? 'btn-primary' : 'btn-secondary');

  if (st.tab === 'weekly') {
    var weeks = res.weeklyRecap || [];
    if (countInfo) countInfo.textContent = weeks.length + ' minggu tercatat';
    if (weeks.length === 0) {
      box.innerHTML = '<p style="padding:24px;color:var(--text-muted);text-align:center;">Belum ada rekap mingguan.</p>';
      return;
    }
    var wSlice = getClientPageSlice(weeks, st);
    box.innerHTML = '<table class="data-table"><thead><tr><th>Periode Minggu (Sen–Min)</th><th>Jumlah Kasus</th><th>Total Lembar Reject</th><th>Total Kerugian (Rp)</th><th>Bagian Terbanyak</th></tr></thead><tbody>' +
      wSlice.pageItems.map(function(w) {
        var tag = w.isCurrentWeek ? ' <span class="status-pill" style="background:#fee2e2;color:#dc2626;font-size:10px;">Minggu Ini</span>' : (w.isLastWeek ? ' <span class="status-pill neutral" style="font-size:10px;">Minggu Lalu</span>' : '');
        return '<tr><td><strong>' + w.rangeLabel + '</strong>' + tag + '</td><td>' + w.kasusCount + ' kasus</td><td><strong style="color:#dc2626;">' + w.totalLembar + ' Lembar</strong></td><td><strong>Rp ' + w.totalKerugian.toLocaleString('id-ID') + '</strong></td><td><span class="status-pill sublim">' + w.topBagian + '</span></td></tr>';
      }).join('') + '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'rejectReport',
        page: wSlice.page,
        pageSize: wSlice.pageSize,
        totalItems: wSlice.totalItems,
        totalPages: wSlice.totalPages,
        onChange: function(p, sz) {
          window.rejectFilterState.page = p;
          window.rejectFilterState.pageSize = sz;
          renderRejectTablesFromCache();
        }
      });
    return;
  }

  if (st.tab === 'operator') {
    var ops = (res.operatorRecap || []).filter(function(o) {
      if (st.bagian !== 'all' && o.bagian !== st.bagian) return false;
      if (q && (o.nama || '').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (countInfo) countInfo.textContent = ops.length + ' personel';
    if (ops.length === 0) {
      box.innerHTML = '<p style="padding:24px;color:var(--text-muted);text-align:center;">Belum ada data operator.</p>';
      return;
    }
    var oSlice = getClientPageSlice(ops, st);
    box.innerHTML = '<table class="data-table"><thead><tr><th>Nama Operator / PIC</th><th>Bagian Terakhir</th><th>Jumlah Kasus</th><th>Total Lembar Reject</th><th>Total Kerugian (Rp)</th></tr></thead><tbody>' +
      oSlice.pageItems.map(function(o) {
        return '<tr><td><strong>' + o.nama + '</strong></td><td>' + o.bagian + '</td><td>' + o.kasusCount + ' kali</td><td><strong style="color:#dc2626;">' + o.totalLembar + ' Lembar</strong></td><td><strong style="color:#ea580c;">Rp ' + o.totalKerugian.toLocaleString('id-ID') + '</strong></td></tr>';
      }).join('') + '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'rejectReport',
        page: oSlice.page,
        pageSize: oSlice.pageSize,
        totalItems: oSlice.totalItems,
        totalPages: oSlice.totalPages,
        onChange: function(p, sz) {
          window.rejectFilterState.page = p;
          window.rejectFilterState.pageSize = sz;
          renderRejectTablesFromCache();
        }
      });
    return;
  }

  // Default: Catatan Detail
  var list = (res.list || []).filter(function(r) {
    if (st.bagian !== 'all' && r.bagian !== st.bagian) return false;
    if (q) {
      var hay = ((r.namaOperator || '') + ' ' + (r.bagian || '') + ' ' + (r.bahan || '') + ' ' + (r.noOrder || '') + ' ' + (r.penyebab || '')).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
  if (countInfo) countInfo.textContent = list.length + ' catatan ditampilkan';

  var canManageReject = getStagePermissions().canSeeFinance;
  if (list.length === 0) {
    box.innerHTML = '<div style="padding:28px;text-align:center;"><p style="color:var(--text-muted);margin-bottom:12px;">Belum ada laporan reject pada filter ini.</p>' +
      (canManageReject ? '<button class="btn btn-primary btn-sm" onclick="openRejectModal()">+ Catat Laporan Reject</button>' : '') +
    '</div>';
    return;
  }

  var dSlice = getClientPageSlice(list, st);
  box.innerHTML = '<table class="data-table"><thead><tr>' +
    '<th>Tanggal</th><th>Bagian</th><th>Nama Operator</th><th>Bahan / Kain</th><th>Lembar</th><th>Harga / Lembar</th><th>Total Kerugian</th><th>Penyebab &amp; Tindak Lanjut</th>' + (canManageReject ? '<th>Aksi</th>' : '') +
  '</tr></thead><tbody>' +
    dSlice.pageItems.map(function(r) {
      return '<tr>' +
        '<td class="cell-highlight">' + r.tanggal + (r.noOrder && r.noOrder !== '-' ? '<div style="font-size:10px;color:var(--text-muted);">Order: ' + r.noOrder + '</div>' : '') + '</td>' +
        '<td><span class="status-pill sublim">' + r.bagian + '</span></td>' +
        '<td><strong>' + r.namaOperator + '</strong></td>' +
        '<td>' + r.bahan + '</td>' +
        '<td><strong style="color:#dc2626;">' + r.jumlahLembar + ' Lbr</strong></td>' +
        '<td>Rp ' + r.hargaPerLembar.toLocaleString('id-ID') + '</td>' +
        '<td><strong style="color:#ea580c;">Rp ' + r.totalKerugian.toLocaleString('id-ID') + '</strong></td>' +
        '<td style="font-size:12px;">' + r.penyebab + '<div style="font-size:10px;color:var(--text-muted);margin-top:2px;">Status: ' + r.statusTindakan + '</div></td>' +
        (canManageReject ? '<td><div style="display:flex;gap:4px;">' +
          '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openRejectModal(\'' + r.rejectId + '\')">Edit</button>' +
          '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteReject(\'' + r.rejectId + '\')">Hapus</button>' +
        '</div></td>' : '') +
      '</tr>';
    }).join('') + '</tbody></table>' +
    buildArteesPaginationHtml({
      key: 'rejectReport',
      page: dSlice.page,
      pageSize: dSlice.pageSize,
      totalItems: dSlice.totalItems,
      totalPages: dSlice.totalPages,
      onChange: function(p, sz) {
        window.rejectFilterState.page = p;
        window.rejectFilterState.pageSize = sz;
        renderRejectTablesFromCache();
      }
    });
}

function updateRejectModalTotalPreview() {
  var lbr = parseFloat(document.getElementById('rejLembar') ? document.getElementById('rejLembar').value : 0) || 0;
  var hrg = parseFloat(document.getElementById('rejHarga') ? document.getElementById('rejHarga').value : 0) || 0;
  var el = document.getElementById('rejTotalPreview');
  if (el) el.textContent = 'Rp ' + Math.round(lbr * hrg).toLocaleString('id-ID');
}

function openRejectModal(rejectId) {
  var res = window.cachedRejectDashboard || {};
  var existing = rejectId ? (res.list || []).find(function(x) { return x.rejectId === rejectId; }) : null;
  var todayStr = res.todayStr || new Date().toISOString().slice(0, 10);

  var empListHtml = (res.employees || []).map(function(n) {
    return '<option value="' + String(n).replace(/"/g, '&quot;') + '">';
  }).join('');
  var fabListHtml = (res.fabrics || []).map(function(f) {
    return '<option value="' + String(f).replace(/"/g, '&quot;') + '">';
  }).join('');

  var bagians = ['Desain / Layout', 'Printing / Sublim', 'Press', 'Cutting', 'QC', 'Jahit / Konveksi', 'Packing'];
  var bagOpts = bagians.map(function(b) {
    return '<option value="' + b + '"' + (existing && existing.bagian === b ? ' selected' : '') + '>' + b + '</option>';
  }).join('');

  var tindList = ['Evaluasi / Ditanggung Usaha', 'Sudah Dibriefing', 'Potong Kasbon'];
  var tindOpts = tindList.map(function(t) {
    return '<option value="' + t + '"' + (existing && existing.statusTindakan === t ? ' selected' : '') + '>' + t + '</option>';
  }).join('');

  var html =
    '<div class="modal-card" style="max-width:560px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>' + (existing ? '✏️ Edit Laporan Reject' : '⚠️ Catat Laporan Reject (Human Error)') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveReject(event, \'' + (rejectId || '') + '\')">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Tanggal Kejadian *</label><input type="date" id="rejTanggal" class="input-control" style="width:100%;" value="' + (existing ? existing.tanggal : todayStr) + '" required></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Bagian Penyebab *</label><select id="rejBagian" class="select-control" style="width:100%;" required>' + bagOpts + '</select></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Nama Operator / PIC *</label><input type="text" id="rejNama" list="rejEmpDatalist" class="input-control" style="width:100%;" required value="' + (existing ? String(existing.namaOperator).replace(/"/g, '&quot;') : '') + '" placeholder="Pilih / ketik nama"><datalist id="rejEmpDatalist">' + empListHtml + '</datalist></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Jenis Bahan / Kain *</label><input type="text" id="rejBahan" list="rejFabDatalist" class="input-control" style="width:100%;" required value="' + (existing ? String(existing.bahan).replace(/"/g, '&quot;') : '') + '" placeholder="Pilih / ketik bahan"><datalist id="rejFabDatalist">' + fabListHtml + '</datalist></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Jumlah Reject (Lembar) *</label><input type="number" id="rejLembar" class="input-control" style="width:100%;" min="0.5" step="0.5" required value="' + (existing ? existing.jumlahLembar : 1) + '" oninput="updateRejectModalTotalPreview()"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Harga Kerugian / Lembar (Rp) *</label><input type="number" id="rejHarga" class="input-control" style="width:100%;" min="0" step="500" required value="' + (existing ? existing.hargaPerLembar : 25000) + '" oninput="updateRejectModalTotalPreview()"></div>' +
          '</div>' +
          '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:10px 14px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-size:12px;font-weight:700;color:#991b1b;">Estimasi Total Kerugian:</span>' +
            '<strong id="rejTotalPreview" style="font-size:18px;color:#dc2626;">Rp 0</strong>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">No. Order Terkait (Opsional)</label><input type="text" id="rejOrder" class="input-control" style="width:100%;" value="' + (existing && existing.noOrder !== '-' ? String(existing.noOrder).replace(/"/g, '&quot;') : '') + '" placeholder="Contoh: ORD-202611-001"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Status Tindak Lanjut</label><select id="rejTindakan" class="select-control" style="width:100%;">' + tindOpts + '</select></div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Penyebab / Keterangan *</label>' +
            '<input type="text" id="rejPenyebab" class="input-control" style="width:100%;" required value="' + (existing ? String(existing.penyebab).replace(/"/g, '&quot;') : '') + '" placeholder="Contoh: Salah ukuran pola / press gosong / tinta blur">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveReject">Simpan Laporan Reject</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
  updateRejectModalTotalPreview();
}

function handleSaveReject(e, rejectId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveReject');
  var payload = {
    rejectId: rejectId || undefined,
    tanggal: document.getElementById('rejTanggal').value,
    bagian: document.getElementById('rejBagian').value,
    namaOperator: document.getElementById('rejNama').value,
    bahan: document.getElementById('rejBahan').value,
    jumlahLembar: document.getElementById('rejLembar').value,
    hargaPerLembar: document.getElementById('rejHarga').value,
    noOrder: document.getElementById('rejOrder').value || '-',
    statusTindakan: document.getElementById('rejTindakan').value,
    penyebab: document.getElementById('rejPenyebab').value
  };
  callBackend('apiSaveRejectReport', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadRejectReportView(document.getElementById('viewContainer'));
  });
}

function handleDeleteReject(rejectId) {
  if (!confirm('Hapus catatan laporan reject ini?')) return;
  callBackend('apiDeleteRejectReport', rejectId).then(function(res) {
    showToast(res.message, 'success');
    loadRejectReportView(document.getElementById('viewContainer'));
  });
}

// ============================================================================
// 1. DASHBOARD VIEW (DREAMS AI SAAS HERO & METRIC CARDS)
// ============================================================================
function handleGlobalQuickSearch(q) {
  var term = String(q || '').trim();
  if (!term) return;
  switchTab('orderOnline');
  setTimeout(function() {
    var inp = document.getElementById('orderSearchInput');
    if (inp) {
      inp.value = term;
      handleOrderSearch('Online');
    }
  }, 150);
}

function loadDashboardView(container) {
  var userName = appState.user ? appState.user.namaLengkap : 'Owner';

  container.innerHTML =
    // WELCOME HEADER & PERIOD SELECTOR (PERSIS REFERENSI)
    '<div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;margin-bottom:18px;">' +
      '<div>' +
        '<div style="font-size:13px;color:var(--text-muted);font-weight:600;">Selamat datang kembali, ' + userName + ' 👋</div>' +
        '<h2 style="margin:2px 0 4px;font-size:24px;font-weight:900;color:#0f172a;letter-spacing:-0.4px;">ARTEES Business Dashboard</h2>' +
        '<div style="font-size:12px;color:var(--text-muted);">Pantau performa penjualan, antrean produksi sublim, konveksi &amp; arus kas hari ini.</div>' +
      '</div>' +
      '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:rgba(255,255,255,0.8);padding:5px 8px;border-radius:12px;border:1px solid rgba(255,255,255,0.9);box-shadow:var(--shadow-sm);">' +
        '<span style="font-size:12px;">📅</span>' +
        '<button type="button" class="floor-filter-pill" id="dashPer_today" onclick="fetchDashboardAnalytics(\'today\')">Hari Ini</button>' +
        '<button type="button" class="floor-filter-pill" id="dashPer_7days" onclick="fetchDashboardAnalytics(\'7days\')">7 Hari</button>' +
        '<button type="button" class="floor-filter-pill active" id="dashPer_30days" onclick="fetchDashboardAnalytics(\'30days\')">30 Hari</button>' +
        '<button type="button" class="floor-filter-pill" id="dashPer_month" onclick="fetchDashboardAnalytics(\'month\')">Bulan Ini</button>' +
        '<button type="button" class="floor-filter-pill" id="dashPer_lastMonth" onclick="fetchDashboardAnalytics(\'lastMonth\')">Bulan Lalu</button>' +
        '<button type="button" class="floor-filter-pill" id="dashPer_all" onclick="fetchDashboardAnalytics(\'all\')">Semua</button>' +
      '</div>' +
    '</div>' +

    '<div class="metrics-grid" id="dashMetrics" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat KPI &amp; Grafik...</div></div>' +
    '</div>' +

    '<div id="dashMonthlyCompareBox" style="margin-bottom:16px;"></div>' +

    // 4 PANEL GRAFIK GLASSMORPHISM
    '<div id="dashChartsArea"></div>' +

    // ACTION ALERTS: DEADLINE & STOK MENIPIS
    '<div id="dashAlertsArea" style="margin-bottom:16px;"></div>' +

    // BARIS BAWAH: BEST SELLING MODELS & RECENT ORDERS (PERSIS REFERENSI)
    '<div class="dash-glass-grid-equal">' +
      '<div class="content-card">' +
        '<div class="card-header">' +
          '<h3>🏷️ Best Selling Models</h3>' +
          '<button class="btn btn-secondary btn-sm" onclick="switchTab(\'report\')">Lihat Semua</button>' +
        '</div>' +
        '<div class="table-responsive" id="dashBestModelsBox">' +
          '<p style="padding:20px;color:var(--text-muted);">Memuat model terlaris...</p>' +
        '</div>' +
      '</div>' +
      '<div class="content-card">' +
        '<div class="card-header">' +
          '<h3>🧾 Recent Orders</h3>' +
          '<button class="btn btn-secondary btn-sm" onclick="switchTab(\'orderOnline\')">Lihat Semua</button>' +
        '</div>' +
        '<div class="table-responsive" id="dashRecentOrders">' +
          '<p style="padding:20px;color:var(--text-muted);">Memuat daftar pesanan...</p>' +
        '</div>' +
      '</div>' +
    '</div>';

  // Fetch data aktual dari backend
  callBackend('apiGetOrders', { pageSize: 5 }).then(function(res) {
    if (res && res.items) {
      renderDashboardRecent(res.items);
    }
  });

  fetchDashboardAnalytics('30days');
}

function fetchDashboardAnalytics(period) {
  window.currentDashPeriod = period || '30days';
  ['today', '7days', '30days', 'month', 'lastMonth', 'all'].forEach(function(p) {
    var el = document.getElementById('dashPer_' + p);
    if (el) {
      if (p === window.currentDashPeriod) el.classList.add('active');
      else el.classList.remove('active');
    }
  });

  var labelMap = {
    'today': 'Hari Ini',
    '7days': '7 Hari Terakhir',
    '30days': '30 Hari Terakhir',
    'month': 'Bulan Ini',
    'lastMonth': 'Bulan Lalu',
    'all': 'Semua Waktu'
  };
  var infoEl = document.getElementById('dashPeriodInfo');
  if (infoEl) infoEl.textContent = 'Periode aktif: ' + (labelMap[window.currentDashPeriod] || '30 Hari Terakhir');

  callBackend('apiGetDashboardAnalytics', { period: window.currentDashPeriod }).then(function(res) {
    if (res && res.kpi) {
      renderDashboardAnalytics(res);
    }
  });
}

function openWorksheetWithDeadlineFilter(targetType) {
  window.pendingFloorFilter = {
    stage: 'deadline',
    date: 'all',
    type: targetType || 'all'
  };
  switchTab('worksheet');
}

function openDeadlineAlertsModal() {
  var list = window.cachedDashDeadlineAlerts || [];
  var rowsHtml = '';
  if (list.length === 0) {
    rowsHtml = '<div style="text-align:center;padding:28px 16px;color:#16a34a;font-size:13px;font-weight:600;">✅ Semua deadline order aman! Tidak ada pesanan jatuh tempo hari ini atau terlambat.</div>';
  } else {
    rowsHtml = list.map(function(d) {
      var ordId = d.orderId || d.id || '';
      var badge = d.isLate
        ? '<span style="background:#fee2e2;color:#dc2626;font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;">TERLAMBAT</span>'
        : '<span style="background:#fef3c7;color:#b45309;font-size:10px;font-weight:700;padding:2px 8px;border-radius:999px;">HARI INI</span>';
      var detailBtn = ordId
        ? '<button class="btn btn-secondary btn-sm" style="font-size:11px;padding:4px 8px;" onclick="closeModal();openOrderDetailModal(\'' + String(ordId).replace(/'/g, "\\'") + '\',\'' + String(d.nomorOrder || '').replace(/'/g, "\\'") + '\')">Detail</button>'
        : '';
      return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;margin-bottom:8px;background:#fff;">' +
        '<div style="min-width:0;">' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<strong style="font-size:13px;color:var(--text-main);">' + (d.nomorOrder || '-') + '</strong>' +
            badge +
          '</div>' +
          '<div style="font-size:12px;color:var(--text-muted);margin-top:2px;">' + (d.pelanggan || '-') + ' • <strong>' + (d.totalPcs || 0) + ' Pcs</strong> • Deadline: <strong>' + (d.deadline || '-') + '</strong></div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-shrink:0;">' +
          detailBtn +
          '<button class="btn btn-primary btn-sm" style="font-size:11px;padding:4px 10px;" onclick="closeModal();openWorksheetWithDeadlineFilter(\'' + String(d.tipe || 'all').replace(/'/g, "\\'") + '\')">Lembar Kerja</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  var html =
    '<div style="padding:20px;max-width:560px;width:95vw;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">' +
        '<div>' +
          '<h3 style="margin:0;font-size:16px;font-weight:700;color:var(--text-main);">⏰ Perhatian Deadline Order</h3>' +
          '<p style="margin:2px 0 0;font-size:12px;color:var(--text-muted);">Daftar pesanan aktif yang jatuh tempo hari ini atau melewati deadline (' + list.length + ' Order)</p>' +
        '</div>' +
        '<button class="btn btn-secondary btn-sm" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div style="max-height:58vh;overflow-y:auto;padding-right:2px;">' + rowsHtml + '</div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border);">' +
        '<button class="btn btn-secondary btn-sm" onclick="closeModal()">Tutup</button>' +
        '<button class="btn btn-primary btn-sm" onclick="closeModal();openWorksheetWithDeadlineFilter(\'all\')">Buka Lembar Kerja (Filter Deadline)</button>' +
      '</div>' +
    '</div>';
  openModal(html);
}

function openProfitBreakdownModal() {
  var data = window.cachedDashProfitData;
  if (!data || !data.isOwner) return;
  var k = data.kpi || {};
  var pb = data.profitBreakdown || { byModel: [], byOrder: [] };
  window.profitModalTab = window.profitModalTab || 'model';

  var hppBahan = k.estimasiHppBahan !== undefined ? k.estimasiHppBahan : (k.estimasiHpp || 0);
  var tarifJahit = k.estimasiTarifJahit || 0;
  var totalModal = k.estimasiHpp || 0;
  var omzet = k.totalOmzet || 0;
  var laba = k.estimasiLaba || 0;
  var margin = k.marginPct || 0;
  var kasKeluar = k.kasKeluar || 0;

  var html =
    '<div class="modal-card" style="max-width:780px;width:96vw;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">👑 Rincian Estimasi Laba Bersih (Owner Only)</h3>' +
          '<p style="margin:2px 0 0;font-size:12px;color:var(--text-muted);">Opsi B: Total Modal Produksi = HPP Bahan/Sublim + Tarif Jahit per Model</p>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin-bottom:14px;">' +
          '<div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:10px 12px;">' +
            '<div style="font-size:11px;color:var(--text-muted);">Total Omzet</div>' +
            '<div style="font-size:15px;font-weight:700;color:#0f172a;">Rp ' + omzet.toLocaleString('id-ID') + '</div>' +
          '</div>' +
          '<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:10px 12px;">' +
            '<div style="font-size:11px;color:#9a3412;">HPP Bahan/Sublim</div>' +
            '<div style="font-size:15px;font-weight:700;color:#ea580c;">- Rp ' + hppBahan.toLocaleString('id-ID') + '</div>' +
          '</div>' +
          '<div style="background:#fefce8;border:1px solid #fde047;border-radius:10px;padding:10px 12px;">' +
            '<div style="font-size:11px;color:#854d0e;">Tarif Jahit Model</div>' +
            '<div style="font-size:15px;font-weight:700;color:#ca8a04;">- Rp ' + tarifJahit.toLocaleString('id-ID') + '</div>' +
          '</div>' +
          '<div style="background:' + (laba >= 0 ? '#f0fdf4;border:1px solid #bbf7d0' : '#fef2f2;border:1px solid #fecaca') + ';border-radius:10px;padding:10px 12px;">' +
            '<div style="font-size:11px;color:var(--text-muted);">Est. Laba (' + margin + '%)</div>' +
            '<div style="font-size:15px;font-weight:700;color:' + (laba >= 0 ? '#16a34a' : '#dc2626') + ';">Rp ' + laba.toLocaleString('id-ID') + '</div>' +
          '</div>' +
        '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);background:#f8fafc;padding:8px 12px;border-radius:8px;margin-bottom:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">' +
          '<span>Total Modal Produksi (HPP + Jahit): <strong>Rp ' + totalModal.toLocaleString('id-ID') + '</strong></span>' +
          '<span>Pembanding Pengeluaran Kas Operasional Periode Ini: <strong>Rp ' + kasKeluar.toLocaleString('id-ID') + '</strong></span>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">' +
          '<div style="display:flex;gap:6px;">' +
            '<button id="pbTabModel" class="btn btn-sm btn-primary" onclick="switchProfitBreakdownTab(\'model\')">📊 Rincian per Model (' + (pb.byModel || []).length + ')</button>' +
            '<button id="pbTabOrder" class="btn btn-sm btn-secondary" onclick="switchProfitBreakdownTab(\'order\')">🧾 Rincian per Order (' + (pb.byOrder || []).length + ')</button>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button class="btn btn-secondary btn-sm" onclick="exportProfitBreakdownCsv()">📥 Export CSV</button>' +
            '<button class="btn btn-secondary btn-sm" onclick="closeModal();switchTab(\'hpp\')">🔒 Atur HPP Model</button>' +
          '</div>' +
        '</div>' +
        '<div id="profitBreakdownTableBox" class="table-responsive" style="max-height:46vh;overflow-y:auto;"></div>' +
      '</div>' +
    '</div>';
  openModal(html);
  renderProfitBreakdownTable();
}

function switchProfitBreakdownTab(tab) {
  window.profitModalTab = tab;
  var b1 = document.getElementById('pbTabModel');
  var b2 = document.getElementById('pbTabOrder');
  if (b1) b1.className = 'btn btn-sm ' + (tab === 'model' ? 'btn-primary' : 'btn-secondary');
  if (b2) b2.className = 'btn btn-sm ' + (tab === 'order' ? 'btn-primary' : 'btn-secondary');
  renderProfitBreakdownTable();
}

function renderProfitBreakdownTable() {
  var box = document.getElementById('profitBreakdownTableBox');
  var data = window.cachedDashProfitData;
  if (!box || !data) return;
  var pb = data.profitBreakdown || { byModel: [], byOrder: [] };
  var tab = window.profitModalTab || 'model';

  if (tab === 'order') {
    var ords = pb.byOrder || [];
    if (ords.length === 0) {
      box.innerHTML = '<p style="padding:20px;color:var(--text-muted);">Belum ada data order pada periode ini.</p>';
      return;
    }
    box.innerHTML = '<table class="data-table"><thead><tr><th>No. Order</th><th>Pelanggan</th><th>Pcs</th><th>Omzet</th><th>HPP+Jahit</th><th>Laba</th><th>Margin</th><th>Aksi</th></tr></thead><tbody>' +
      ords.map(function(o) {
        return '<tr>' +
          '<td class="cell-highlight">' + o.nomorOrder + '</td>' +
          '<td>' + o.pelanggan + '</td>' +
          '<td>' + o.pcs + '</td>' +
          '<td>Rp ' + o.omzet.toLocaleString('id-ID') + '</td>' +
          '<td>Rp ' + o.totalModal.toLocaleString('id-ID') + '</td>' +
          '<td><strong style="color:' + (o.laba >= 0 ? '#16a34a' : '#dc2626') + ';">Rp ' + o.laba.toLocaleString('id-ID') + '</strong></td>' +
          '<td>' + o.marginPct + '%</td>' +
          '<td><button class="btn btn-secondary btn-sm" onclick="closeModal();openOrderDetailModal(\'' + o.orderId + '\',\'' + String(o.nomorOrder || '').replace(/'/g, "\\'") + '\')">Detail</button></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';
    return;
  }

  var mods = pb.byModel || [];
  if (mods.length === 0) {
    box.innerHTML = '<p style="padding:20px;color:var(--text-muted);">Belum ada rincian model pada periode ini.</p>';
    return;
  }
  box.innerHTML = '<table class="data-table"><thead><tr><th>Model Produk</th><th>Pcs</th><th>Omzet</th><th>HPP/Pcs</th><th>Jahit/Pcs</th><th>Total Modal</th><th>Est. Laba</th><th>Margin</th></tr></thead><tbody>' +
    mods.map(function(m) {
      return '<tr>' +
        '<td><strong>' + m.namaModel + '</strong>' + (m.isDefaultHpp ? ' <span class="status-pill neutral" style="font-size:10px;">Default HPP</span>' : '') + '</td>' +
        '<td>' + m.pcs + '</td>' +
        '<td>Rp ' + m.omzet.toLocaleString('id-ID') + '</td>' +
        '<td>Rp ' + m.hppUnit.toLocaleString('id-ID') + '</td>' +
        '<td>Rp ' + m.jahitUnit.toLocaleString('id-ID') + '</td>' +
        '<td>Rp ' + m.totalModal.toLocaleString('id-ID') + '</td>' +
        '<td><strong style="color:' + (m.laba >= 0 ? '#16a34a' : '#dc2626') + ';">Rp ' + m.laba.toLocaleString('id-ID') + '</strong></td>' +
        '<td><strong>' + m.marginPct + '%</strong></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';
}

function exportProfitBreakdownCsv() {
  var data = window.cachedDashProfitData;
  if (!data || !data.profitBreakdown) return;
  var mods = data.profitBreakdown.byModel || [];
  var totPcs = 0, totOmz = 0, totModal = 0, totLaba = 0;
  var rows = mods.map(function(m, idx) {
    var pcs = parseFloat(m.pcs) || 0;
    var omz = parseFloat(m.omzet) || 0;
    var mod = parseFloat(m.totalModal) || 0;
    var laba = parseFloat(m.laba) || 0;
    totPcs += pcs; totOmz += omz; totModal += mod; totLaba += laba;
    return [idx + 1, m.namaModel, pcs, omz, parseFloat(m.hppUnit) || 0, parseFloat(m.jahitUnit) || 0, mod, laba, (m.marginPct || 0) + '%'];
  });
  var avgMargin = totOmz > 0 ? Math.round((totLaba / totOmz) * 1000) / 10 : 0;
  downloadProfessionalExcelReport({
    filename: 'Rincian_Laba_HPP_' + (new Date().toISOString().slice(0, 10)),
    sheetName: 'Rincian Laba HPP',
    title: 'LAPORAN RINCIAN LABA & HPP PER MODEL — ARTEES SYSTEM',
    subtitle: 'Total Model: ' + rows.length + ' Model Produk',
    summary: [
      { label: 'Total Qty Terjual', value: totPcs.toLocaleString('id-ID') + ' Pcs' },
      { label: 'Total Omzet', value: 'Rp ' + Math.round(totOmz).toLocaleString('id-ID'), color: '#1e40af', bg: '#eff6ff' },
      { label: 'Total Modal (HPP + Jahit)', value: 'Rp ' + Math.round(totModal).toLocaleString('id-ID'), color: '#b45309', bg: '#fffbeb' },
      { label: 'Estimasi Laba Bersih', value: 'Rp ' + Math.round(totLaba).toLocaleString('id-ID') + ' (' + avgMargin + '%)', color: '#15803d', bg: '#f0fdf4' }
    ],
    headers: ['No', 'Model Produk', 'Qty (Pcs)', 'Omzet (Rp)', 'HPP Bahan/Pcs (Rp)', 'Tarif Jahit/Pcs (Rp)', 'Total Modal (Rp)', 'Estimasi Laba (Rp)', 'Margin (%)'],
    colTypes: ['number', 'text', 'number', 'currency', 'currency', 'currency', 'currency', 'currency', 'center'],
    rows: rows,
    totalRow: ['', 'TOTAL', totPcs, Math.round(totOmz), '', '', Math.round(totModal), Math.round(totLaba), avgMargin + '%']
  });
}

function switchDashMomMetric(metric) {
  window.dashMomChartMetric = metric || 'omzet';
  renderDashboardMonthlyCompare();
}

function renderDashboardMonthlyCompare() {
  var box = document.getElementById('dashMonthlyCompareBox');
  var mc = window.cachedDashMonthlyCompare;
  if (!box) return;
  if (!mc) {
    box.innerHTML = '';
    return;
  }

  var metric = window.dashMomChartMetric || 'omzet';
  var isPcs = metric === 'pcs';
  var t = mc.thisMonth || {};
  var l = mc.lastMonth || {};

  function momBadge(pct) {
    if (pct === 0 || pct === null || pct === undefined) {
      return '<span style="background:#f1f5f9;color:#475569;font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;">0%</span>';
    }
    var up = pct > 0;
    return '<span style="background:' + (up ? '#dcfce7;color:#15803d' : '#fee2e2;color:#dc2626') + ';font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;">' + (up ? '↑ Naik ' : '↓ Turun ') + Math.abs(pct) + '%</span>';
  }

  var cardsHtml =
    '<div style="background:rgba(255,255,255,0.78);border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span style="font-size:11px;font-weight:700;color:var(--text-muted);">OMZET PENJUALAN</span>' + momBadge(mc.diffOmzetPct) + '</div>' +
      '<div style="font-size:16px;font-weight:800;color:#0f172a;">Rp ' + (t.omzet || 0).toLocaleString('id-ID') + '</div>' +
      '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + mc.lastMonthLabel + ': <strong>Rp ' + (l.omzet || 0).toLocaleString('id-ID') + '</strong></div>' +
    '</div>' +
    '<div style="background:rgba(255,255,255,0.78);border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span style="font-size:11px;font-weight:700;color:var(--text-muted);">VOLUME ORDER &amp; PCS</span>' + momBadge(mc.diffPcsPct) + '</div>' +
      '<div style="font-size:16px;font-weight:800;color:#4f46e5;">' + (t.orders || 0) + ' Order / ' + (t.pcs || 0) + ' Pcs</div>' +
      '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + mc.lastMonthLabel + ': <strong>' + (l.orders || 0) + ' Order / ' + (l.pcs || 0) + ' Pcs</strong></div>' +
    '</div>' +
    '<div style="background:rgba(255,255,255,0.78);border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span style="font-size:11px;font-weight:700;color:var(--text-muted);">PEMASUKAN KAS</span>' + momBadge(mc.diffKasMasukPct) + '</div>' +
      '<div style="font-size:16px;font-weight:800;color:#16a34a;">Rp ' + (t.kasMasuk || 0).toLocaleString('id-ID') + '</div>' +
      '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + mc.lastMonthLabel + ': <strong>Rp ' + (l.kasMasuk || 0).toLocaleString('id-ID') + '</strong></div>' +
    '</div>';

  if (t.laba !== null && t.laba !== undefined) {
    cardsHtml +=
      '<div style="background:linear-gradient(135deg,#faf5ff,#ffffff);border:1px solid #d8b4fe;border-radius:12px;padding:12px 14px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span style="font-size:11px;font-weight:700;color:#6d28d9;">EST. LABA (OWNER)</span>' + momBadge(mc.diffLabaPct) + '</div>' +
        '<div style="font-size:16px;font-weight:800;color:' + (t.laba >= 0 ? '#16a34a' : '#dc2626') + ';">Rp ' + (t.laba || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + mc.lastMonthLabel + ': <strong>Rp ' + (l.laba || 0).toLocaleString('id-ID') + '</strong></div>' +
      '</div>';
  } else {
    cardsHtml +=
      '<div style="background:rgba(255,255,255,0.78);border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;"><span style="font-size:11px;font-weight:700;color:var(--text-muted);">PENGELUARAN KAS</span></div>' +
        '<div style="font-size:16px;font-weight:800;color:#dc2626;">Rp ' + (t.kasKeluar || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + mc.lastMonthLabel + ': <strong>Rp ' + (l.kasKeluar || 0).toLocaleString('id-ID') + '</strong></div>' +
      '</div>';
  }

  // Interactive SVG Paired Bar Chart per Minggu (Minggu 1 - Minggu 4)
  var buckets = mc.weeklyBuckets || [];
  var maxV = 1;
  buckets.forEach(function(b) {
    var v1 = isPcs ? b.thisPcs : b.thisOmzet;
    var v2 = isPcs ? b.lastPcs : b.lastOmzet;
    if (v1 > maxV) maxV = v1;
    if (v2 > maxV) maxV = v2;
  });

  var w = 480, h = 160, padL = 16, padR = 16, padT = 18, padB = 28;
  var plotW = w - padL - padR, plotH = h - padT - padB;
  var slotW = plotW / 4;
  var barW = Math.min(26, slotW * 0.30);

  var barsSvg = buckets.map(function(b, idx) {
    var vThis = isPcs ? b.thisPcs : b.thisOmzet;
    var vLast = isPcs ? b.lastPcs : b.lastOmzet;
    var hThis = Math.round((vThis / maxV) * plotH);
    var hLast = Math.round((vLast / maxV) * plotH);
    var cx = padL + slotW * idx + slotW / 2;
    var xLast = cx - barW - 3;
    var xThis = cx + 3;
    var yLast = padT + plotH - hLast;
    var yThis = padT + plotH - hThis;
    var lblLast = isPcs ? (vLast + ' Pcs') : ('Rp ' + vLast.toLocaleString('id-ID'));
    var lblThis = isPcs ? (vThis + ' Pcs') : ('Rp ' + vThis.toLocaleString('id-ID'));

    return '<rect x="' + xLast + '" y="' + yLast + '" width="' + barW + '" height="' + Math.max(3, hLast) + '" rx="4" fill="#cbd5e1"><title>' + b.label + ' (' + mc.lastMonthLabel + '): ' + lblLast + '</title></rect>' +
           '<rect x="' + xThis + '" y="' + yThis + '" width="' + barW + '" height="' + Math.max(3, hThis) + '" rx="4" fill="url(#momGrad)"><title>' + b.label + ' (' + mc.thisMonthLabel + '): ' + lblThis + '</title></rect>' +
           '<text x="' + cx + '" y="' + (h - 7) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#475569">' + b.label + '</text>';
  }).join('');

  box.innerHTML =
    '<div class="content-card" style="padding:18px;background:linear-gradient(135deg,rgba(255,255,255,0.92),rgba(248,250,252,0.88));border:1px solid rgba(255,255,255,0.95);">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">' +
        '<div>' +
          '<h3 style="margin:0;font-size:15px;font-weight:800;color:#0f172a;">📅 Perbandingan Bulanan: ' + mc.thisMonthLabel + ' vs ' + mc.lastMonthLabel + '</h3>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">Pantau pertumbuhan omzet, produksi, kas, dan laba bulan berjalan dibanding bulan lalu.</div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-sm ' + (!isPcs ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;" onclick="switchDashMomMetric(\'omzet\')">💰 Omzet (Rp)</button>' +
          '<button type="button" class="btn btn-sm ' + (isPcs ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;" onclick="switchDashMomMetric(\'pcs\')">👕 Qty (Pcs)</button>' +
          '<button type="button" class="btn btn-sm btn-secondary" style="font-size:11px;" onclick="fetchDashboardAnalytics(\'lastMonth\')">Buka Data ' + mc.lastMonthLabel + ' →</button>' +
        '</div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;align-items:center;">' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">' + cardsHtml + '</div>' +
        '<div style="background:rgba(255,255,255,0.72);border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:11px;color:var(--text-muted);">' +
            '<strong>Grafik Mingguan (Tgl 1–31)</strong>' +
            '<span><span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:#6366f1;margin-right:3px;"></span>' + mc.thisMonthLabel + ' &nbsp; <span style="display:inline-block;width:9px;height:9px;border-radius:2px;background:#cbd5e1;margin-right:3px;"></span>' + mc.lastMonthLabel + '</span>' +
          '</div>' +
          '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
            '<defs><linearGradient id="momGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#6366f1"/><stop offset="100%" stop-color="#8b5cf6"/></linearGradient></defs>' +
            '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1"/>' +
            barsSvg +
          '</svg>' +
        '</div>' +
      '</div>' +
    '</div>';
}

function renderDashboardAnalytics(data) {
  var k = data.kpi || {};
  var pipe = data.pipeline || {};
  var grid = document.getElementById('dashMetrics');
  var chartsArea = document.getElementById('dashChartsArea');
  var alertsArea = document.getElementById('dashAlertsArea');
  window.cachedDashDeadlineAlerts = data.deadlineAlerts || [];
  window.cachedDashProfitData = data;
  window.cachedDashMonthlyCompare = data.monthlyCompare || null;
  renderDashboardMonthlyCompare();

  if (grid) {
    var colsHtml =
      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple"><svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1.41 16.09V20h-2.67v-1.93c-1.71-.36-3.16-1.46-3.27-3.4h1.96c.1 1.05.82 1.87 2.65 1.87 1.96 0 2.4-.98 2.4-1.59 0-.83-.44-1.61-2.67-2.14-2.48-.6-4.18-1.62-4.18-3.67 0-1.72 1.39-2.84 3.11-3.21V4h2.67v1.95c1.86.45 2.79 1.86 2.85 3.39H14.3c-.05-1.11-.64-1.87-2.22-1.87-1.5 0-2.4.68-2.4 1.64 0 .84.65 1.39 2.67 1.91s4.18 1.39 4.18 3.91c-.01 1.83-1.38 2.83-3.12 3.16z"/></svg></div>' +
          '<span class="badge-trend">' + (k.totalOrders || 0) + ' Order / ' + (k.totalPcs || 0) + ' Pcs</span>' +
        '</div>' +
        '<div class="metric-title">Total Omzet Penjualan</div>' +
        '<div class="metric-value">Rp ' + ((k.totalOmzet || 0).toLocaleString('id-ID')) + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Online: ' + (k.onlinePcs || 0) + ' Pcs • Offline: ' + (k.offlinePcs || 0) + ' Pcs' + ((k.makloonOmzet || 0) > 0 ? (' • Makloon: Rp ' + k.makloonOmzet.toLocaleString('id-ID')) : '') + '</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box orange"><svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/></svg></div>' +
          '<span class="badge-trend" style="background:#fee2e2;color:#dc2626;">Tagihan</span>' +
        '</div>' +
        '<div class="metric-title">Piutang / Belum Lunas</div>' +
        '<div class="metric-value" style="color:' + ((k.totalPiutang || 0) > 0 ? '#dc2626' : '#16a34a') + ';">Rp ' + ((k.totalPiutang || 0).toLocaleString('id-ID')) + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Sisa tagihan order periode ini</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple"><svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5z"/></svg></div>' +
          '<span class="badge-trend" style="background:#ffedd5;color:#c2410c;">Produksi</span>' +
        '</div>' +
        '<div class="metric-title">Antrean Produksi Aktif</div>' +
        '<div class="metric-value">' + (pipe.aktifPcs || 0) + ' <span style="font-size:14px;font-weight:600;">Pcs</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Sublim: ' + (pipe.belumSublimPcs || 0) + ' • QC: ' + (pipe.belumQcPcs || 0) + ' • Siap Kirim: ' + (pipe.siapKirimPcs || 0) + '</div>' +
      '</div>' +

      '<div class="metric-card" onclick="openDeadlineAlertsModal()" style="cursor:pointer;transition:transform 0.15s ease,box-shadow 0.15s ease;" title="Klik untuk melihat rincian pesanan jatuh tempo">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box green"><svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg></div>' +
          '<span class="badge-trend" style="background:' + ((data.deadlineAlerts || []).length > 0 ? '#fef3c7;color:#b45309' : '#dcfce7;color:#15803d') + ';">Deadline</span>' +
        '</div>' +
        '<div class="metric-title">Perhatian Deadline</div>' +
        '<div class="metric-value">' + (data.deadlineAlerts || []).length + ' <span style="font-size:14px;font-weight:600;">Order</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Jatuh tempo hari ini / lewat • <em style="color:var(--primary);font-style:normal;font-weight:600;">Klik lihat rincian</em></div>' +
      '</div>';

    if (data.isOwner && k.estimasiLaba !== null) {
      colsHtml +=
        '<div class="metric-card" onclick="openProfitBreakdownModal()" style="cursor:pointer;border:1.5px solid #c4b5fd;background:linear-gradient(135deg,#faf5ff,#ffffff);transition:transform 0.15s ease,box-shadow 0.15s ease;" title="Klik untuk melihat rincian Laba, HPP &amp; Tarif Jahit">' +
          '<div class="metric-card-header">' +
            '<div class="metric-icon-box purple">👑</div>' +
            '<span class="badge-trend" style="background:#ede9fe;color:#6d28d9;">Owner • Margin ' + (k.marginPct || 0) + '%</span>' +
          '</div>' +
          '<div class="metric-title">Estimasi Laba Bersih</div>' +
          '<div class="metric-value" style="color:' + (k.estimasiLaba >= 0 ? '#16a34a' : '#dc2626') + ';">Rp ' + k.estimasiLaba.toLocaleString('id-ID') + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Modal Est: Rp ' + (k.estimasiHpp || 0).toLocaleString('id-ID') + ' (HPP+Jahit) • <em style="color:var(--primary);font-style:normal;font-weight:600;">Klik rincian</em></div>' +
        '</div>';
    }
    grid.innerHTML = colsHtml;
  }

  // RENDER 4 PANEL GRAFIK GLASSMORPHISM (AREA LINE, DONUT, HORIZONTAL BARS, FUNNEL)
  if (chartsArea) {
    var trend = data.dailyTrend || [];
    var maxOmzet = 1;
    for (var t = 0; t < trend.length; t++) {
      if (trend[t].omzet > maxOmzet) maxOmzet = trend[t].omzet;
    }

    // 1. SVG SMOOTH AREA-LINE CHART (REVENUE OVERVIEW)
    var areaChartHtml = '';
    if (trend.length === 0) {
      areaChartHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:50px 0;">Belum ada transaksi pada periode ini.</p>';
    } else {
      var w = 520, h = 165, padL = 16, padR = 16, padT = 18, padB = 26;
      var plotW = w - padL - padR;
      var plotH = h - padT - padB;
      var pts = trend.map(function(d, idx) {
        var x = trend.length === 1 ? (padL + plotW / 2) : (padL + (idx * plotW / (trend.length - 1)));
        var y = padT + plotH - ((d.omzet / maxOmzet) * plotH);
        return { x: Math.round(x), y: Math.round(y), d: d };
      });
      var lineStr = pts.map(function(p) { return p.x + ',' + p.y; }).join(' ');
      var areaStr = pts[0].x + ',' + (padT + plotH) + ' ' + lineStr + ' ' + pts[pts.length - 1].x + ',' + (padT + plotH);

      areaChartHtml =
        '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:175px;overflow:visible;">' +
          '<defs>' +
            '<linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
              '<stop offset="0%" stop-color="#6366f1" stop-opacity="0.38"/>' +
              '<stop offset="100%" stop-color="#6366f1" stop-opacity="0.02"/>' +
            '</linearGradient>' +
          '</defs>' +
          '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1"/>' +
          '<line x1="' + padL + '" y1="' + (padT + plotH / 2) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH / 2) + '" stroke="#f1f5f9" stroke-dasharray="4 4" stroke-width="1"/>' +
          '<polygon points="' + areaStr + '" fill="url(#revAreaGrad)"/>' +
          '<polyline fill="none" stroke="#4f46e5" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="' + lineStr + '"/>' +
          pts.map(function(p, idx) {
            var tgl = p.d.date ? (p.d.date.substring(8, 10) + '/' + p.d.date.substring(5, 7)) : '-';
            var showLbl = (trend.length <= 7 || idx === 0 || idx === trend.length - 1 || idx % Math.ceil(trend.length / 5) === 0);
            return '<g>' +
              '<circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="#ffffff" stroke="#4f46e5" stroke-width="2.5"><title>' + p.d.date + ' • Rp ' + p.d.omzet.toLocaleString('id-ID') + ' (' + p.d.pcs + ' Pcs)</title></circle>' +
              (showLbl ? '<text x="' + p.x + '" y="' + (h - 6) + '" text-anchor="middle" font-size="10" fill="#64748b">' + tgl + '</text>' : '') +
            '</g>';
          }).join('') +
        '</svg>';
    }

    // 2. SVG DONUT CHART (ORDERS OVERVIEW)
    var sDone = pipe.selesaiPcs || 0;
    var sReady = pipe.siapKirimPcs || 0;
    var sQc = pipe.belumQcPcs || 0;
    var sSub = pipe.belumSublimPcs || 0;
    var pTotal = Math.max(1, sDone + sReady + sQc + sSub);
    var segs = [
      { label: 'Selesai / Terkirim', val: sDone, color: '#3b82f6' },
      { label: 'Siap Kirim', val: sReady, color: '#38bdf8' },
      { label: 'QC / Jahit Konveksi', val: sQc, color: '#8b5cf6' },
      { label: 'Belum Sublim', val: sSub, color: '#f43f5e' }
    ];
    var rDonut = 48, circ = 2 * Math.PI * rDonut, offsetAcc = 0;
    var donutSvg =
      '<svg viewBox="0 0 130 130" style="width:136px;height:136px;flex-shrink:0;">' +
        '<circle cx="65" cy="65" r="' + rDonut + '" fill="none" stroke="#f1f5f9" stroke-width="18"/>' +
        segs.map(function(sg) {
          var len = (sg.val / pTotal) * circ;
          var dash = len + ' ' + circ;
          var dashOff = -offsetAcc;
          offsetAcc += len;
          return sg.val > 0 ? '<circle cx="65" cy="65" r="' + rDonut + '" fill="none" stroke="' + sg.color + '" stroke-width="18" stroke-dasharray="' + dash + '" stroke-dashoffset="' + dashOff + '" transform="rotate(-90 65 65)"/>' : '';
        }).join('') +
        '<text x="65" y="62" text-anchor="middle" font-size="17" font-weight="900" fill="#0f172a">' + (sDone + sReady + sQc + sSub) + '</text>' +
        '<text x="65" y="77" text-anchor="middle" font-size="10" fill="#64748b">Total PCS</text>' +
      '</svg>';

    var donutLegend = segs.map(function(sg) {
      var pct = Math.round((sg.val / pTotal) * 100);
      return '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:12px;">' +
        '<span style="display:flex;align-items:center;gap:7px;"><span style="width:9px;height:9px;border-radius:50%;background:' + sg.color + ';display:inline-block;"></span>' + sg.label + '</span>' +
        '<span style="font-weight:700;color:#0f172a;">' + sg.val + ' <small style="color:var(--text-muted);font-weight:500;">(' + pct + '%)</small></span>' +
      '</div>';
    }).join('');

    // 3. CHANNEL SOURCES (HORIZONTAL GRADIENT BARS)
    var channels = data.channels || [];
    var chGrads = [
      'linear-gradient(90deg,#4f46e5,#60a5fa)',
      'linear-gradient(90deg,#0284c7,#38bdf8)',
      'linear-gradient(90deg,#7c3aed,#c084fc)',
      'linear-gradient(90deg,#ec4899,#f472b6)',
      'linear-gradient(90deg,#059669,#34d399)'
    ];
    var chTotalPcs = Math.max(1, k.totalPcs || 1);
    var chHtml = channels.length === 0
      ? '<p style="color:var(--text-muted);font-size:12px;">Belum ada data channel.</p>'
      : channels.map(function(c, idx) {
          var pct = Math.round((c.pcs / chTotalPcs) * 100);
          var gr = chGrads[idx % chGrads.length];
          return '<div style="display:grid;grid-template-columns:120px 1fr 48px;align-items:center;gap:10px;margin-bottom:12px;font-size:12px;">' +
            '<span style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + c.name + '</span>' +
            '<div style="height:10px;background:#eef2ff;border-radius:99px;overflow:hidden;">' +
              '<div style="width:' + Math.max(4, pct) + '%;height:100%;background:' + gr + ';border-radius:99px;"></div>' +
            '</div>' +
            '<span style="text-align:right;font-weight:700;color:#475569;">' + pct + '%</span>' +
          '</div>';
        }).join('');

    // 4. PRODUCTION PIPELINE FUNNEL (CORONG 4 WARNA)
    var fTotal = Math.max(1, sDone + sReady + sQc + sSub);
    var fSublimDone = sQc + sReady + sDone;
    var fQcDone = sReady + sDone;
    var fShipDone = sDone;
    var funnelSteps = [
      { title: 'Order Masuk', val: sDone + sReady + sQc + sSub, w: '100%', grad: 'linear-gradient(135deg,#4f46e5,#6366f1)' },
      { title: 'Selesai Sublim', val: fSublimDone, w: '82%', grad: 'linear-gradient(135deg,#0ea5e9,#38bdf8)' },
      { title: 'Lolos QC / Siap Kirim', val: fQcDone, w: '64%', grad: 'linear-gradient(135deg,#8b5cf6,#a855f7)' },
      { title: 'Terkirim / Selesai', val: fShipDone, w: '48%', grad: 'linear-gradient(135deg,#ec4899,#f472b6)' }
    ];
    var funnelHtml = funnelSteps.map(function(fs) {
      var pct = Math.round((fs.val / fTotal) * 100);
      return '<div style="display:grid;grid-template-columns:1fr 120px;align-items:center;gap:12px;margin-bottom:8px;">' +
        '<div style="display:flex;justify-content:center;">' +
          '<div style="width:' + fs.w + ';background:' + fs.grad + ';color:#fff;padding:7px 10px;border-radius:10px;text-align:center;font-weight:800;font-size:12px;box-shadow:0 4px 10px rgba(79,70,229,0.18);">' +
            fs.val + ' Pcs' +
          '</div>' +
        '</div>' +
        '<div style="font-size:11px;line-height:1.25;"><strong style="color:#0f172a;">' + pct + '%</strong><br><span style="color:var(--text-muted);">' + fs.title + '</span></div>' +
      '</div>';
    }).join('');

    window._dashReceivablesList = Array.isArray(data.customerReceivables) ? data.customerReceivables : [];
    var totalPiutangAll = window._dashReceivablesList.reduce(function(sum, r) { return sum + (parseFloat(r.sisaPiutang) || 0); }, 0);

    chartsArea.innerHTML =
      '<div class="content-card" style="padding:18px;margin-bottom:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px;flex-wrap:wrap;gap:8px;">' +
          '<div>' +
            '<h4 style="margin:0;font-size:15px;font-weight:800;">📈 Revenue Overview</h4>' +
            '<div style="font-size:20px;font-weight:900;color:#0f172a;margin-top:4px;">Rp ' + (k.totalOmzet || 0).toLocaleString('id-ID') + '</div>' +
          '</div>' +
          '<span class="badge-trend">' + (k.totalPcs || 0) + ' Pcs Terjual</span>' +
        '</div>' +
        areaChartHtml +
      '</div>' +

      (k.totalPiutang !== null ?
        '<div class="content-card" style="padding:18px;border-top:3px solid #dc2626;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:14px;">' +
            '<div>' +
              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                '<h4 style="margin:0;font-size:15px;font-weight:800;">💳 Laporan Piutang Tiap Konsumen</h4>' +
                '<span class="status-pill" style="background:#fef2f2;color:#dc2626;font-weight:700;">' +
                  window._dashReceivablesList.length + ' Konsumen • Total Rp ' + Math.round(totalPiutangAll).toLocaleString('id-ID') +
                '</span>' +
              '</div>' +
              '<small style="color:var(--text-muted);">Klik nama konsumen atau tombol aksi di dalam box untuk langsung kelola tagihan</small>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<input type="text" id="dashReceivablesSearch" class="input-control search-input" style="min-width:190px;padding:6px 10px;font-size:12px;" placeholder="Cari nama konsumen..." oninput="renderDashReceivablesTable()">' +
              '<a href="#" onclick="openInvoicesForCustomer(\'\', \'unpaid\'); return false;" class="btn btn-secondary btn-sm" style="color:var(--primary);font-weight:700;text-decoration:none;">Lihat Semua Tagihan →</a>' +
            '</div>' +
          '</div>' +
          '<div id="dashReceivablesBox"></div>' +
        '</div>'
      : '');

    if (k.totalPiutang !== null) {
      renderDashReceivablesTable();
    }
  }

  // RENDER TABEL BEST SELLING MODELS
  var bmBox = document.getElementById('dashBestModelsBox');
  if (bmBox) {
    var topModels = data.topModels || [];
    if (topModels.length === 0) {
      bmBox.innerHTML = '<p style="padding:20px;color:var(--text-muted);">Belum ada data model terjual pada periode ini.</p>';
    } else {
      var bmHtml = '<table class="data-table"><thead><tr><th>#</th><th>Model Jersey</th><th>PCS Terjual</th><th>Omzet</th></tr></thead><tbody>';
      topModels.forEach(function(m, idx) {
        bmHtml += '<tr>' +
          '<td>' + (idx + 1) + '</td>' +
          '<td><strong>' + m.namaModel + '</strong></td>' +
          '<td><strong>' + m.pcs + '</strong> Pcs</td>' +
          '<td>Rp ' + (m.omzet || 0).toLocaleString('id-ID') + '</td>' +
        '</tr>';
      });
      bmHtml += '</tbody></table>';
      bmBox.innerHTML = bmHtml;
    }
  }

  // RENDER ACTION ALERTS: DEADLINE & STOK MENIPIS
  if (alertsArea) {
    var dlList = data.deadlineAlerts || [];
    var lowList = data.lowStockItems || [];
    if (dlList.length === 0 && lowList.length === 0) {
      alertsArea.innerHTML = '';
    } else {
      var dlHtml = dlList.length === 0
        ? '<p style="font-size:12px;color:#16a34a;margin:0;">✅ Semua deadline order aman.</p>'
        : dlList.slice(0, 6).map(function(d) {
            return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px dashed #fde68a;font-size:12px;">' +
              '<span><strong>' + d.nomorOrder + '</strong> (' + d.pelanggan + ' • ' + d.totalPcs + ' Pcs)</span>' +
              '<span style="font-weight:700;color:' + (d.isLate ? '#dc2626' : '#d97706') + ';">' + (d.isLate ? 'TERLAMBAT: ' : 'HARI INI: ') + d.deadline + '</span>' +
            '</div>';
          }).join('') +
          (dlList.length > 6 ? '<div style="font-size:11px;color:#b45309;font-weight:700;margin-top:6px;">+' + (dlList.length - 6) + ' order lainnya — klik "Cek Produksi" untuk lihat semua</div>' : '');

      var lowHtml = lowList.length === 0
        ? '<p style="font-size:12px;color:#16a34a;margin:0;">✅ Semua stok bahan kain aman.</p>'
        : lowList.map(function(s) {
            return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px dashed #fecaca;font-size:12px;">' +
              '<span><strong>' + s.nama + '</strong></span>' +
              '<span style="font-weight:700;color:#dc2626;">Sisa: ' + s.stok + ' ' + s.satuan + '</span>' +
            '</div>';
          }).join('');

      alertsArea.innerHTML =
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px;">' +
          '<div class="content-card" style="padding:14px;border-left:4px solid #f59e0b;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
              '<h4 style="margin:0;font-size:13px;font-weight:700;color:#b45309;">⏰ Peringatan Deadline Order</h4>' +
              '<button class="btn btn-secondary btn-sm" style="font-size:10px;" onclick="openWorksheetWithDeadlineFilter(\'all\')">Cek Produksi</button>' +
            '</div>' +
            dlHtml +
          '</div>' +
          '<div class="content-card" style="padding:14px;border-left:4px solid #dc2626;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
              '<h4 style="margin:0;font-size:13px;font-weight:700;color:#b91c1c;">📦 Stok Bahan Menipis (≤ 5)</h4>' +
              '<button class="btn btn-secondary btn-sm" style="font-size:10px;" onclick="switchTab(\'inventory\')">Cek Inventory</button>' +
            '</div>' +
            lowHtml +
          '</div>' +
        '</div>';
    }
  }
}

function openInvoicesForCustomer(customerQuery, statusVal) {
  window.invoicesHubTab = 'customer';
  window.pendingInvoiceFilter = {
    q: customerQuery || '',
    status: statusVal || 'unpaid'
  };
  switchTab('invoices');
}

function renderDashReceivablesTable() {
  var box = document.getElementById('dashReceivablesBox');
  if (!box) return;
  var raw = window._dashReceivablesList || [];
  var qEl = document.getElementById('dashReceivablesSearch');
  var q = qEl ? String(qEl.value || '').trim().toLowerCase() : '';

  var list = raw.filter(function(r) {
    if (!q) return true;
    if ((r.pelanggan || '').toLowerCase().indexOf(q) !== -1) return true;
    return (r.orders || []).some(function(o) {
      return (o.nomorOrder || '').toLowerCase().indexOf(q) !== -1;
    });
  });

  if (list.length === 0) {
    box.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:13px;">' +
      (raw.length === 0 ? '✅ Tidak ada piutang konsumen yang belum lunas.' : 'Tidak ada konsumen yang cocok dengan pencarian.') +
    '</div>';
    return;
  }

  var html = '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px;">';

  list.forEach(function(r) {
    var totalTag = Math.round(parseFloat(r.totalTagihan) || 0);
    var totalBayar = Math.round(parseFloat(r.totalBayar) || 0);
    var sisa = Math.round(parseFloat(r.sisaPiutang) || 0);
    var pct = totalTag > 0 ? Math.min(100, Math.round((totalBayar / totalTag) * 100)) : 0;
    var escCust = String(r.pelanggan || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');

    var waNum = String(r.noWa || '').replace(/[^0-9]/g, '');
    if (waNum.indexOf('0') === 0) waNum = '62' + waNum.substring(1);
    var hrNow = new Date().getHours();
    var greetTime = hrNow < 11 ? 'pagi' : (hrNow < 15 ? 'siang' : (hrNow < 18 ? 'sore' : 'malam'));
    var waMsg = encodeURIComponent(
      '*REMINDER PEMBAYARAN ORDER – ARTEES*\n\n' +
      'Halo Kak, selamat ' + greetTime + '. 😊\n\n' +
      'Izin mengingatkan kembali terkait pembayaran order Kakak.\n\n' +
      '📋 *Detail Tagihan:*\n' +
      'Total Tagihan: Rp ' + sisa.toLocaleString('id-ID') + '\n\n' +
      'Mohon bantuannya untuk melakukan pembayaran apabila belum diproses.\n\n' +
      'Jika pembayaran sudah dilakukan, silakan abaikan pesan ini dan mohon kirimkan bukti transfernya kepada kami.\n\n' +
      'Terima kasih atas perhatian dan kerja samanya, Kak. 🙏\n\n' +
      '*ARTEES – Printing Sublim*'
    );
    var waLink = waNum
      ? '<a href="https://wa.me/' + waNum + '?text=' + waMsg + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" style="width:100%;text-align:center;color:#15803d;border-color:#bbf7d0;background:#f0fdf4;text-decoration:none;font-weight:700;">💬 Tagih WA</a>'
      : '<span style="font-size:11px;color:var(--text-muted);font-style:italic;">No. WA belum diisi</span>';

    html += '<div class="metric-card" style="padding:14px;border:1px solid var(--border-color);display:flex;flex-direction:column;justify-content:space-between;gap:10px;margin:0;">' +
      '<div>' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">' +
          '<a href="#" onclick="openInvoicesForCustomer(\'' + escCust + '\', \'unpaid\'); return false;" style="font-size:13px;font-weight:800;color:var(--primary);text-decoration:none;line-height:1.3;">' + r.pelanggan + '</a>' +
          '<span class="badge-trend" style="font-size:10px;white-space:nowrap;">' + pct + '% Lunas</span>' +
        '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + (r.noWa || 'No. WA belum diisi') + '</div>' +
      '</div>' +
      '<div>' +
        '<div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;">Sisa Piutang</div>' +
        '<div style="font-size:19px;font-weight:900;color:#dc2626;margin-top:2px;">Rp ' + sisa.toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:6px;">Terbayar Rp ' + totalBayar.toLocaleString('id-ID') + ' / Rp ' + totalTag.toLocaleString('id-ID') + '</div>' +
        '<div style="height:6px;background:#e2e8f0;border-radius:999px;overflow:hidden;margin-top:4px;">' +
          '<div style="height:100%;width:' + pct + '%;background:linear-gradient(90deg,#6366f1,#22c55e);"></div>' +
        '</div>' +
      '</div>' +
      '<div style="display:flex;padding-top:4px;">' + waLink + '</div>' +
    '</div>';
  });

  html += '</div>';
  box.innerHTML = html;
}

function renderDashboardRecent(items) {
  var tableEl = document.getElementById('dashRecentOrders');
  if (!tableEl) return;

  if (items.length === 0) {
    tableEl.innerHTML = '<p style="padding: 20px; color: var(--text-muted);">Belum ada data pesanan.</p>';
    return;
  }

  var html = '<table class="data-table"><thead><tr>' +
    '<th>No. Order</th>' +
    '<th>Pelanggan</th>' +
    '<th>Platform / Akun</th>' +
    '<th>Total PCS</th>' +
    '<th>Tagihan</th>' +
    '<th>Status Bayar</th>' +
    '<th>Status Order</th>' +
    '</tr></thead><tbody>';

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    html += '<tr>' +
      '<td class="cell-highlight">' + it.nomorOrder + '</td>' +
      '<td><strong>' + it.namaPelanggan + '</strong><br><small style="color:var(--text-muted);">' + it.nomorWa + '</small></td>' +
      '<td>' + it.platform + ' (' + it.akunToko + ')</td>' +
      '<td>' + it.totalPcs + ' PCS</td>' +
      '<td>Rp ' + it.totalTagihan.toLocaleString('id-ID') + '</td>' +
      '<td><span class="status-pill ' + (it.statusBayar === 'Lunas' ? 'success' : 'neutral') + '">' + it.statusBayar + '</span></td>' +
      '<td><span class="status-pill sublim">' + it.statusOrder + '</span></td>' +
    '</tr>';
  }

  html += '</tbody></table>';
  tableEl.innerHTML = html;
}

// ============================================================================
// 2. ORDER MANAGEMENT VIEW (ONLINE & OFFLINE SEPARATE FORMS)
// ============================================================================
function loadOrdersView(container, tipeOrder) {
  window.currentOrdersTabType = tipeOrder;
  var isMakloonView = (tipeOrder === 'Makloon');
  if (isMakloonView && !window.makloonSubTab) window.makloonSubTab = 'orders';
  if (!window.orderListFilter || window.orderListFilter.tipe !== tipeOrder) {
    window.orderListFilter = {
      tipe: tipeOrder,
      datePreset: 'all',
      dateFrom: '',
      dateTo: '',
      pelanggan: '',
      platform: '',
      status: '',
      statusBayar: '',
      search: '',
      page: 1,
      pageSize: 25
    };
  }
  var perms = getStagePermissions();
  var canCreateMklSJ = perms.canSeeFinance || perms.canQc || perms.canSublim || perms.canCutting;
  var showOrderFilters = (!isMakloonView || window.makloonSubTab === 'orders');
  var f = window.orderListFilter;
  var chipBtn = function(key, label) {
    var active = (f.datePreset === key);
    return '<button type="button" class="btn btn-sm ' + (active ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;padding:4px 10px;" onclick="setOrderDatePreset(\'' + tipeOrder + '\', \'' + key + '\')">' + label + '</button>';
  };

  container.innerHTML = 
    '<div class="content-card">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:10px;">' +
        '<div>' +
          '<h3 style="margin:0;">' + (isMakloonView ? 'Order Makloon &amp; Surat Jalan Klien' : ('Daftar Order ' + tipeOrder)) + '</h3>' +
          (isMakloonView ?
            '<div style="display:flex;gap:6px;margin-top:8px;">' +
              '<button type="button" id="btnMklTabOrders" class="btn ' + (window.makloonSubTab === 'orders' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="switchMakloonSubTab(\'orders\')">📋 Daftar Order Makloon</button>' +
              '<button type="button" id="btnMklTabSJ" class="btn ' + (window.makloonSubTab === 'sj' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="switchMakloonSubTab(\'sj\')">🚚 Surat Jalan Makloon</button>' +
            '</div>' : '') +
        '</div>' +
        '<div class="card-toolbar">' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="fetchOrdersTable(\'' + tipeOrder + '\')" style="color:var(--primary);font-weight:700;">Muat Ulang Data ↺</button>' +
          (showOrderFilters
            ? '<input type="text" id="orderSearchInput" class="input-control search-input" value="' + String(f.search || '').replace(/"/g, '&quot;') + '" placeholder="Cari No. Order / Pelanggan / Penerima / PO..." oninput="handleOrderSearch(\'' + tipeOrder + '\')">'
            : '') +
          (isMakloonView && canCreateMklSJ ?
            '<button class="btn btn-secondary" style="color:#0f766e;border-color:#99f6e4;background:#f0fdfa;font-weight:700;" onclick="openCreateMakloonSJModal()">🚚 + Surat Jalan Makloon</button>' : '') +
          (perms.canSeeFinance && showOrderFilters ?
            '<button class="btn btn-primary" onclick="openOrderModal(\'' + tipeOrder + '\')">' +
              '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Input Order ' + tipeOrder +
            '</button>' : ''
          ) +
        '</div>' +
      '</div>' +
      (showOrderFilters ?
        '<div style="padding:12px 18px;background:#f8fafc;border-bottom:1px solid var(--border-color);">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:10px;">' +
            '<span style="font-size:11px;font-weight:700;color:var(--text-muted);margin-right:4px;">📅 Tanggal:</span>' +
            chipBtn('all', 'Semua') +
            chipBtn('today', 'Hari Ini') +
            chipBtn('yesterday', 'Kemarin') +
            chipBtn('3days', '3 Hari Terakhir') +
            chipBtn('7days', '7 Hari Terakhir') +
            chipBtn('month', 'Bulan Ini') +
            '<div style="display:flex;align-items:center;gap:4px;margin-left:auto;flex-wrap:wrap;">' +
              '<input type="date" id="ordDateFrom" class="input-control" style="font-size:11px;padding:4px 8px;" value="' + (f.dateFrom || '') + '" onchange="onOrderFilterChange(\'' + tipeOrder + '\', true)" title="Dari Tanggal">' +
              '<span style="font-size:11px;color:var(--text-muted);">s/d</span>' +
              '<input type="date" id="ordDateTo" class="input-control" style="font-size:11px;padding:4px 8px;" value="' + (f.dateTo || '') + '" onchange="onOrderFilterChange(\'' + tipeOrder + '\', true)" title="Sampai Tanggal">' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:end;">' +
            '<div>' +
              '<label style="font-size:10px;font-weight:700;color:var(--text-muted);display:block;margin-bottom:2px;">👤 Pelanggan</label>' +
              '<select id="ordFilterPelanggan" class="select-control" style="width:100%;font-size:12px;padding:5px 8px;" onchange="onOrderFilterChange(\'' + tipeOrder + '\')">' +
                '<option value="">Semua Pelanggan</option>' +
              '</select>' +
            '</div>' +
            (tipeOrder === 'Online' ?
              '<div>' +
                '<label style="font-size:10px;font-weight:700;color:var(--text-muted);display:block;margin-bottom:2px;">🛒 Platform</label>' +
                '<select id="ordFilterPlatform" class="select-control" style="width:100%;font-size:12px;padding:5px 8px;" onchange="onOrderFilterChange(\'' + tipeOrder + '\')">' +
                  '<option value="">Semua Platform</option>' +
                '</select>' +
              '</div>' : '') +
            '<div>' +
              '<label style="font-size:10px;font-weight:700;color:var(--text-muted);display:block;margin-bottom:2px;">⚙️ Status Order</label>' +
              '<select id="ordFilterStatus" class="select-control" style="width:100%;font-size:12px;padding:5px 8px;" onchange="onOrderFilterChange(\'' + tipeOrder + '\')">' +
                '<option value="">Semua Status</option>' +
              '</select>' +
            '</div>' +
            (!isMakloonView ?
              '<div>' +
                '<label style="font-size:10px;font-weight:700;color:var(--text-muted);display:block;margin-bottom:2px;">💳 Status Bayar</label>' +
                '<select id="ordFilterBayar" class="select-control" style="width:100%;font-size:12px;padding:5px 8px;" onchange="onOrderFilterChange(\'' + tipeOrder + '\')">' +
                  '<option value="">Semua Pembayaran</option>' +
                  '<option value="Belum Bayar"' + (f.statusBayar === 'Belum Bayar' ? ' selected' : '') + '>Belum Bayar</option>' +
                  '<option value="DP / Sebagian"' + (f.statusBayar === 'DP / Sebagian' ? ' selected' : '') + '>DP / Sebagian</option>' +
                  '<option value="Lunas"' + (f.statusBayar === 'Lunas' ? ' selected' : '') + '>Lunas</option>' +
                '</select>' +
              '</div>' : '') +
            '<div style="display:flex;gap:6px;align-items:center;">' +
              '<select id="ordPageSize" class="select-control" style="font-size:12px;padding:5px 8px;flex:1;" onchange="onOrderPageSizeChange(\'' + tipeOrder + '\', this.value)" title="Baris per halaman">' +
                '<option value="10"' + (f.pageSize === 10 ? ' selected' : '') + '>10 / hal</option>' +
                '<option value="25"' + ((!f.pageSize || f.pageSize === 25) ? ' selected' : '') + '>25 / hal</option>' +
                '<option value="50"' + (f.pageSize === 50 ? ' selected' : '') + '>50 / hal</option>' +
              '</select>' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="resetOrderFilters(\'' + tipeOrder + '\')" title="Reset semua filter">Reset ↺</button>' +
            '</div>' +
          '</div>' +
          '<div id="ordersSummaryBar" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin-top:10px;"></div>' +
        '</div>' : '') +
      '<div class="table-responsive" id="ordersTableBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Memuat data...</p>' +
      '</div>' +
      (showOrderFilters ? '<div id="ordersPaginationBar"></div>' : '') +
    '</div>';

  if (isMakloonView && window.makloonSubTab === 'sj') {
    fetchMakloonSJTable();
  } else {
    fetchOrdersTable(tipeOrder);
  }
}

function switchMakloonSubTab(tab) {
  window.makloonSubTab = tab || 'orders';
  loadOrdersView(document.getElementById('viewContainer'), 'Makloon');
}

window.makloonSJPageState = window.makloonSJPageState || { page: 1, pageSize: 25 };

function fetchMakloonSJTable() {
  var box = document.getElementById('ordersTableBox');
  if (!box) return;
  callBackend('apiGetMakloonSuratJalan', '').then(function(res) {
    window.cachedMakloonSJData = res || { suratJalanList: [], makloonOrders: [] };
    renderMakloonSJTableFromCache();
  });
}

function renderMakloonSJTableFromCache() {
  var box = document.getElementById('ordersTableBox');
  if (!box || !window.cachedMakloonSJData) return;
  var list = window.cachedMakloonSJData.suratJalanList || [];
  var isAdminOrOwner = getStagePermissions().canSeeFinance;
  if (list.length === 0) {
    box.innerHTML = '<div style="padding:28px;text-align:center;color:var(--text-muted);">Belum ada Surat Jalan Makloon.<br><button class="btn btn-primary btn-sm" style="margin-top:10px;" onclick="openCreateMakloonSJModal()">+ Buat Surat Jalan Makloon Pertama</button></div>';
    return;
  }
  var mSlice = getClientPageSlice(list, window.makloonSJPageState);
  box.innerHTML = '<table class="data-table"><thead><tr>' +
    '<th>No. Surat Jalan</th><th>Tanggal</th><th>Klien / Brand</th><th>Nama PO</th><th>Layanan</th><th>Total Qty</th><th>Keterangan</th><th>Aksi</th>' +
    '</tr></thead><tbody>' +
    mSlice.pageItems.map(function(sj) {
      return '<tr>' +
        '<td class="cell-highlight">' + sj.noSuratJalan + '</td>' +
        '<td>' + (sj.tanggal || '-') + '</td>' +
        '<td><strong>' + (sj.klien || '-') + '</strong></td>' +
        '<td><strong>' + (sj.namaPo || '-') + '</strong></td>' +
        '<td><span class="status-pill" style="background:#fff7ed;color:#c2410c;border:1px solid #fed7aa;font-weight:700;">' + (sj.layanan || 'Print + Press') + '</span></td>' +
        '<td><strong>' + (sj.totalPcs || 0) + ' PCS</strong></td>' +
        '<td><small style="color:var(--text-muted);">' + (sj.keterangan || '-') + '</small></td>' +
        '<td><div style="display:flex;gap:4px;">' +
          '<button class="btn btn-secondary btn-sm" style="color:#0f766e;font-weight:700;" onclick="printMakloonSuratJalan(\'' + sj.sjId + '\')">🖨️ Cetak SJ</button>' +
          (isAdminOrOwner ? '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteMakloonSJ(\'' + sj.sjId + '\', \'' + sj.noSuratJalan + '\')">Hapus</button>' : '') +
        '</div></td>' +
      '</tr>';
    }).join('') +
    '</tbody></table>' +
    buildArteesPaginationHtml({
      key: 'makloonSJ',
      page: mSlice.page,
      pageSize: mSlice.pageSize,
      totalItems: mSlice.totalItems,
      totalPages: mSlice.totalPages,
      onChange: function(p, sz) {
        window.makloonSJPageState.page = p;
        window.makloonSJPageState.pageSize = sz;
        renderMakloonSJTableFromCache();
      }
    });
}

function openCreateMakloonSJModal() {
  var renderModalWithData = function(data) {
    window.cachedMakloonSJData = data || { suratJalanList: [], makloonOrders: [] };
    var orders = window.cachedMakloonSJData.makloonOrders || [];
    var today = new Date().toISOString().split('T')[0];
    window.currentMakloonSJItems = [{ jenisItem: 'Setelan', bahan: '', ukuran: 'L (Dewasa)', qty: 1, catatan: '' }];

    var ordOpts = '<option value="">-- Pilih Order Makloon (Otomatis Isi) atau Ketik Manual --</option>' +
      orders.map(function(o) {
        return '<option value="' + o.orderId + '">' + o.nomorOrder + ' • ' + o.klien + (o.namaPo && o.namaPo !== '-' ? ' (' + o.namaPo + ')' : '') + ' — ' + o.totalPcs + ' PCS</option>';
      }).join('');

    var html =
      '<div class="modal-card" style="max-width:760px;width:96vw;">' +
        '<div class="modal-header">' +
          '<div><h3 style="margin:0;">🚚 Buat Surat Jalan Makloon (Serah Terima Klien)</h3><small style="color:var(--text-muted);">Khusus pengiriman hasil Print / Print + Press ke Klien (terpisah dari Surat Jalan Konveksi)</small></div>' +
          '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<form onsubmit="handleSaveMakloonSJ(event)">' +
            '<div style="background:#f0fdfa;border:1px solid #99f6e4;padding:10px 12px;border-radius:10px;margin-bottom:12px;">' +
              '<label style="font-size:11px;font-weight:700;color:#0f766e;display:block;margin-bottom:4px;">Tarik Otomatis dari Order Makloon (Opsional)</label>' +
              '<select id="mklSjOrderSelect" class="select-control" style="width:100%;font-size:12px;background:#fff;" onchange="onSelectMakloonOrderForSJ(this.value)">' + ordOpts + '</select>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px;">' +
              '<div><label style="font-size:12px;font-weight:600;">Klien / Brand *</label><input type="text" id="mklSjKlien" class="input-control" style="width:100%;" required placeholder="Nama Klien / Brand"></div>' +
              '<div><label style="font-size:12px;font-weight:600;">Nama PO</label><input type="text" id="mklSjPo" class="input-control" style="width:100%;" placeholder="Contoh: PO Jersey Home"></div>' +
              '<div><label style="font-size:12px;font-weight:600;">Layanan *</label><select id="mklSjLayanan" class="select-control" style="width:100%;"><option value="Print + Press">Print + Press</option><option value="Print Saja">Print Saja</option></select></div>' +
              '<div><label style="font-size:12px;font-weight:600;">Tanggal Kirim *</label><input type="date" id="mklSjTanggal" class="input-control" style="width:100%;" required value="' + today + '"></div>' +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
              '<strong style="font-size:12px;">Rincian Barang Dikirim</strong>' +
              '<button type="button" class="btn btn-secondary btn-sm" onclick="addMakloonSJItemRow()">+ Tambah Baris</button>' +
            '</div>' +
            '<div id="mklSjItemsBox" style="max-height:220px;overflow-y:auto;margin-bottom:12px;"></div>' +
            '<div style="margin-bottom:12px;">' +
              '<label style="font-size:12px;font-weight:600;">Keterangan Pengiriman / Jumlah Koli / Roll</label>' +
              '<input type="text" id="mklSjKet" class="input-control" style="width:100%;" placeholder="Contoh: 2 Ikat / Diambil kurir klien">' +
            '</div>' +
            '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
              '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
              '<button type="submit" class="btn btn-primary" id="btnSaveMklSj">Terbitkan Surat Jalan Makloon</button>' +
            '</div>' +
          '</form>' +
        '</div>' +
      '</div>';
    openModal(html);
    renderMakloonSJItemRows();
  };

  if (window.cachedMakloonSJData && window.cachedMakloonSJData.makloonOrders) {
    renderModalWithData(window.cachedMakloonSJData);
  } else {
    callBackend('apiGetMakloonSuratJalan', '').then(renderModalWithData);
  }
}

function getSjSizeRank_(sz) {
  var s = String(sz || '').toUpperCase().replace(/\s*\(.*?\)\s*/g, '').trim();
  var order = { 'XS': 1, 'S': 2, 'M': 3, 'L': 4, 'XL': 5, 'XXL': 6, '2XL': 6, '3XL': 7, 'XXXL': 7, '4XL': 8, '5XL': 9 };
  return order[s] || 99;
}

function aggregateSuratJalanRows(rows, keyFn, qtyField) {
  var list = Array.isArray(rows) ? rows : [];
  var out = [];
  var map = {};
  for (var i = 0; i < list.length; i++) {
    var r = list[i] || {};
    var k = String(keyFn(r) || '').toLowerCase();
    var q = parseInt(r[qtyField], 10) || 0;
    if (!map[k]) {
      var copy = {};
      for (var prop in r) {
        if (Object.prototype.hasOwnProperty.call(r, prop)) copy[prop] = r[prop];
      }
      copy[qtyField] = q;
      map[k] = copy;
      out.push(copy);
    } else {
      map[k][qtyField] = (parseInt(map[k][qtyField], 10) || 0) + q;
    }
  }
  out.sort(function(a, b) {
    var primaryA = String(a.material || a.bahan || a.jenisItem || a.namaModel || '').trim();
    var primaryB = String(b.material || b.bahan || b.jenisItem || b.namaModel || '').trim();
    var cmpPrimary = primaryA.localeCompare(primaryB, 'id', { sensitivity: 'base', numeric: true });
    if (cmpPrimary !== 0) return cmpPrimary;

    var secA = String(a.lengan || a.bahan || '').trim();
    var secB = String(b.lengan || b.bahan || '').trim();
    var cmpSec = secA.localeCompare(secB, 'id', { sensitivity: 'base', numeric: true });
    if (cmpSec !== 0) return cmpSec;

    var ukA = String(a.ukuran || '').trim();
    var ukB = String(b.ukuran || '').trim();
    var rA = getSjSizeRank_(ukA);
    var rB = getSjSizeRank_(ukB);
    if (rA !== rB) return rA - rB;
    var cmpUk = ukA.localeCompare(ukB, 'id', { sensitivity: 'base', numeric: true });
    if (cmpUk !== 0) return cmpUk;

    return String(keyFn(a) || '').localeCompare(String(keyFn(b) || ''), 'id', { sensitivity: 'base', numeric: true });
  });
  return out;
}

function onSelectMakloonOrderForSJ(orderId) {
  var orders = (window.cachedMakloonSJData && window.cachedMakloonSJData.makloonOrders) || [];
  var ord = orders.find(function(x) { return x.orderId === orderId; });
  if (!ord) return;
  if (document.getElementById('mklSjKlien')) document.getElementById('mklSjKlien').value = ord.klien || '';
  if (document.getElementById('mklSjPo')) document.getElementById('mklSjPo').value = (ord.namaPo && ord.namaPo !== '-') ? ord.namaPo : '';
  if (document.getElementById('mklSjLayanan') && ord.layanan) document.getElementById('mklSjLayanan').value = ord.layanan;
  if (ord.items && ord.items.length > 0) {
    var rawItems = ord.items.map(function(it) {
      return {
        jenisItem: it.jenisItem || 'Setelan',
        bahan: (it.bahan && it.bahan !== '-') ? it.bahan : '',
        ukuran: it.ukuran || '-',
        qty: parseInt(it.qty, 10) || 1,
        catatan: ''
      };
    });
    window.currentMakloonSJItems = aggregateSuratJalanRows(rawItems, function(x) {
      return [x.jenisItem, x.bahan, x.ukuran].join('|');
    }, 'qty');
    renderMakloonSJItemRows();
  }
}

function renderMakloonSJItemRows() {
  var box = document.getElementById('mklSjItemsBox');
  if (!box) return;
  var rows = window.currentMakloonSJItems || [];
  box.innerHTML = rows.map(function(r, idx) {
    return '<div style="display:grid;grid-template-columns:1fr 1.1fr 1fr 75px 1.2fr 30px;gap:6px;align-items:center;margin-bottom:6px;background:#f8fafc;padding:6px;border-radius:8px;border:1px solid var(--border-color);">' +
      '<select class="select-control" style="font-size:11px;padding:4px;" onchange="window.currentMakloonSJItems[' + idx + '].jenisItem=this.value">' +
        '<option value="Setelan"' + (r.jenisItem === 'Setelan' ? ' selected' : '') + '>Setelan</option>' +
        '<option value="Atasan Saja"' + (r.jenisItem === 'Atasan Saja' ? ' selected' : '') + '>Atasan Saja</option>' +
        '<option value="Celana Saja"' + (r.jenisItem === 'Celana Saja' ? ' selected' : '') + '>Celana Saja</option>' +
      '</select>' +
      '<input type="text" class="input-control" style="font-size:11px;padding:4px;" value="' + String(r.bahan || '').replace(/"/g, '&quot;') + '" placeholder="Bahan" oninput="window.currentMakloonSJItems[' + idx + '].bahan=this.value">' +
      '<input type="text" class="input-control" style="font-size:11px;padding:4px;" value="' + String(r.ukuran || '').replace(/"/g, '&quot;') + '" placeholder="Size" oninput="window.currentMakloonSJItems[' + idx + '].ukuran=this.value">' +
      '<input type="number" class="input-control" style="font-size:11px;padding:4px;text-align:center;" min="1" value="' + (r.qty || 1) + '" oninput="window.currentMakloonSJItems[' + idx + '].qty=parseInt(this.value,10)||1">' +
      '<input type="text" class="input-control" style="font-size:11px;padding:4px;" value="' + String(r.catatan || '').replace(/"/g, '&quot;') + '" placeholder="Keterangan" oninput="window.currentMakloonSJItems[' + idx + '].catatan=this.value">' +
      (rows.length > 1 ? '<button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px;color:#dc2626;" onclick="removeMakloonSJItemRow(' + idx + ')">✕</button>' : '<span></span>') +
    '</div>';
  }).join('');
}

function addMakloonSJItemRow() {
  if (!Array.isArray(window.currentMakloonSJItems)) window.currentMakloonSJItems = [];
  window.currentMakloonSJItems.push({ jenisItem: 'Setelan', bahan: '', ukuran: 'L (Dewasa)', qty: 1, catatan: '' });
  renderMakloonSJItemRows();
}

function removeMakloonSJItemRow(idx) {
  if (!Array.isArray(window.currentMakloonSJItems) || window.currentMakloonSJItems.length <= 1) return;
  window.currentMakloonSJItems.splice(idx, 1);
  renderMakloonSJItemRows();
}

function handleSaveMakloonSJ(e) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveMklSj');
  var payload = {
    klien: document.getElementById('mklSjKlien').value.trim(),
    namaPo: document.getElementById('mklSjPo').value.trim() || '-',
    layanan: document.getElementById('mklSjLayanan').value,
    tanggal: document.getElementById('mklSjTanggal').value,
    keterangan: document.getElementById('mklSjKet').value.trim() || '-',
    items: window.currentMakloonSJItems || []
  };
  callBackend('apiCreateMakloonSuratJalan', payload, btn).then(function(res) {
    showToast(res.message || 'Surat Jalan Makloon berhasil diterbitkan!', 'success');
    closeModal();
    window.makloonSubTab = 'sj';
    loadOrdersView(document.getElementById('viewContainer'), 'Makloon');
  });
}

function handleDeleteMakloonSJ(sjId, noSj) {
  if (!confirm('Hapus Surat Jalan Makloon ' + noSj + '?')) return;
  callBackend('apiDeleteMakloonSuratJalan', sjId).then(function(res) {
    showToast(res.message || 'Surat Jalan Makloon dihapus.', 'success');
    fetchMakloonSJTable();
  });
}

function printMakloonSuratJalan(sjId) {
  var list = (window.cachedMakloonSJData && window.cachedMakloonSJData.suratJalanList) || [];
  var sj = list.find(function(x) { return x.sjId === sjId; });
  if (!sj) return;
  var win = window.open('', '_blank', 'width=900,height=820');
  var items = aggregateSuratJalanRows(sj.items || [], function(it) {
    return [it.jenisItem || 'Setelan', it.bahan || '-', it.ukuran || '-', it.catatan || ''].join('|');
  }, 'qty');
  var minRows = 9;
  var rowsHtml = items.map(function(it, idx) {
    return '<tr>' +
      '<td style="text-align:center;">' + (idx + 1) + '</td>' +
      '<td style="font-weight:700;">' + (it.jenisItem || 'Setelan') + '</td>' +
      '<td>' + (it.bahan || '-') + '</td>' +
      '<td style="text-align:center;font-weight:700;">' + (it.ukuran || '-') + '</td>' +
      '<td style="text-align:center;font-weight:700;">' + (it.qty || 0) + '</td>' +
      '<td style="text-align:center;">' + (sj.layanan || 'Print + Press') + '</td>' +
      '<td>' + (it.catatan || '') + '</td>' +
    '</tr>';
  }).join('');
  var emptyHtml = '';
  for (var e = 0; e < Math.max(0, minRows - items.length); e++) {
    emptyHtml += '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>';
  }

  win.document.write(
    '<html><head><title>Surat Jalan Makloon ' + sj.noSuratJalan + '</title>' +
    '<style>' +
      '@page { size: A4 portrait; margin: 12mm; }' +
      'body { font-family: Arial, Helvetica, sans-serif; color: #0a0a0a; padding: 14px; margin: 0; font-size: 12px; }' +
      '.sj-sheet { border: 2px solid #0a0a0a; border-radius: 10px; padding: 18px 20px 22px; background: #fff; }' +
      '.sj-top { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 14px; }' +
      '.sj-brand-box { background: #0a0a0a; color: #fff; padding: 10px 22px 10px 14px; clip-path: polygon(0 0, 100% 0, 92% 100%, 0 100%); display: inline-flex; align-items: center; gap: 12px; min-width: 220px; }' +
      '.sj-logo-img { width: 34px; height: 34px; border-radius: 50%; object-fit: contain; }' +
      '.sj-brand-name { font-size: 18px; font-weight: 900; letter-spacing: 3px; }' +
      '.sj-title { font-size: 24px; font-weight: 900; font-style: italic; border-bottom: 2px solid #0a0a0a; padding-bottom: 2px; }' +
      '.sj-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 20px; margin-bottom: 14px; font-size: 12px; font-weight: 700; }' +
      '.sj-meta-row { display: grid; grid-template-columns: 88px 10px 1fr; align-items: center; }' +
      '.sj-meta-val { border-bottom: 1.5px solid #0a0a0a; padding: 2px 4px; }' +
      '.sj-tbl { width: 100%; border-collapse: collapse; border: 2px solid #0a0a0a; }' +
      '.sj-tbl th { background: #0a0a0a; color: #fff; padding: 7px 6px; font-size: 11px; border: 1px solid #333; }' +
      '.sj-tbl td { border: 1px solid #0a0a0a; padding: 6px; font-size: 11px; height: 22px; }' +
      '.sj-total { margin: 14px 0; text-align: center; font-weight: 900; font-size: 13px; }' +
      '.sj-total span { background: #0a0a0a; color: #fff; padding: 6px 18px; border-radius: 999px; }' +
      '.sj-signs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; text-align: center; margin-top: 20px; font-weight: 800; }' +
      '.sj-sign-line { margin-top: 48px; }' +
      '@media print { .no-print { display: none; } }' +
    '</style></head><body>' +
    '<div class="sj-sheet">' +
      '<div class="sj-top">' +
        '<div class="sj-brand-box"><img class="sj-logo-img" src="' + ARTEES_SJ_LOGO_URI + '" alt="ARTEES"><div class="sj-brand-name">ARTEES</div></div>' +
        '<div class="sj-title">SURAT JALAN MAKLOON</div>' +
      '</div>' +
      '<div class="sj-meta">' +
        '<div class="sj-meta-row"><span>NO. SJ</span><span>:</span><span class="sj-meta-val">' + sj.noSuratJalan + '</span></div>' +
        '<div class="sj-meta-row"><span>KEPADA</span><span>:</span><span class="sj-meta-val">' + (sj.klien || '-') + '</span></div>' +
        '<div class="sj-meta-row"><span>TANGGAL</span><span>:</span><span class="sj-meta-val">' + (sj.tanggal || '-') + '</span></div>' +
        '<div class="sj-meta-row"><span>NAMA PO</span><span>:</span><span class="sj-meta-val">' + (sj.namaPo || '-') + '</span></div>' +
      '</div>' +
      '<table class="sj-tbl">' +
        '<thead><tr><th style="width:32px;">NO</th><th>JENIS ITEM</th><th>BAHAN</th><th style="width:90px;">SIZE</th><th style="width:65px;">QTY</th><th style="width:110px;">LAYANAN</th><th>KETERANGAN</th></tr></thead>' +
        '<tbody>' + rowsHtml + emptyHtml + '</tbody>' +
      '</table>' +
      (sj.keterangan && sj.keterangan !== '-' ? '<div style="margin-top:8px;font-size:11px;"><strong>Catatan Pengiriman:</strong> ' + sj.keterangan + '</div>' : '') +
      '<div class="sj-total"><span>TOTAL QUANTITY : ' + (sj.totalPcs || 0) + ' PCS</span></div>' +
      '<div class="sj-signs">' +
        '<div>PENERIMA (KLIEN),<div class="sj-sign-line">( &nbsp;&nbsp;&nbsp;&nbsp;' + (sj.klien || '') + '&nbsp;&nbsp;&nbsp;&nbsp; )</div></div>' +
        '<div>HORMAT KAMI,<div class="sj-sign-line">( &nbsp;&nbsp;&nbsp;&nbsp;ARTEES SUBLIM&nbsp;&nbsp;&nbsp;&nbsp; )</div></div>' +
      '</div>' +
    '</div>' +
    '<div class="no-print" style="margin-top:16px;text-align:center;"><button onclick="window.print()" style="padding:10px 24px;background:#0a0a0a;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:bold;">🖨️ Cetak / Simpan PDF</button></div>' +
    '</body></html>'
  );
  win.document.close();
}

function formatLocalYmd_(d) {
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, '0');
  var day = String(d.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + day;
}

function setOrderDatePreset(tipeOrder, preset) {
  if (!window.orderListFilter || window.orderListFilter.tipe !== tipeOrder) {
    window.orderListFilter = { tipe: tipeOrder, page: 1, pageSize: 25 };
  }
  var now = new Date();
  var from = '', to = '';
  if (preset === 'today') {
    from = formatLocalYmd_(now);
    to = from;
  } else if (preset === 'yesterday') {
    var yest = new Date(now.getTime() - 86400000);
    from = formatLocalYmd_(yest);
    to = from;
  } else if (preset === '3days') {
    var d3 = new Date(now.getTime() - 2 * 86400000);
    from = formatLocalYmd_(d3);
    to = formatLocalYmd_(now);
  } else if (preset === '7days') {
    var d7 = new Date(now.getTime() - 6 * 86400000);
    from = formatLocalYmd_(d7);
    to = formatLocalYmd_(now);
  } else if (preset === 'month') {
    var mStart = new Date(now.getFullYear(), now.getMonth(), 1);
    from = formatLocalYmd_(mStart);
    to = formatLocalYmd_(now);
  }
  window.orderListFilter.datePreset = preset;
  window.orderListFilter.dateFrom = from;
  window.orderListFilter.dateTo = to;
  window.orderListFilter.page = 1;
  loadOrdersView(document.getElementById('viewContainer'), tipeOrder);
}

function onOrderFilterChange(tipeOrder, isCustomDate) {
  var f = window.orderListFilter || { tipe: tipeOrder, pageSize: 25 };
  if (isCustomDate) f.datePreset = 'custom';
  f.dateFrom = document.getElementById('ordDateFrom') ? document.getElementById('ordDateFrom').value : '';
  f.dateTo = document.getElementById('ordDateTo') ? document.getElementById('ordDateTo').value : '';
  f.pelanggan = document.getElementById('ordFilterPelanggan') ? document.getElementById('ordFilterPelanggan').value : '';
  f.platform = document.getElementById('ordFilterPlatform') ? document.getElementById('ordFilterPlatform').value : '';
  f.status = document.getElementById('ordFilterStatus') ? document.getElementById('ordFilterStatus').value : '';
  f.statusBayar = document.getElementById('ordFilterBayar') ? document.getElementById('ordFilterBayar').value : '';
  f.page = 1;
  window.orderListFilter = f;
  fetchOrdersTable(tipeOrder);
}

function onOrderPageSizeChange(tipeOrder, newSize) {
  if (!window.orderListFilter) window.orderListFilter = { tipe: tipeOrder };
  window.orderListFilter.pageSize = parseInt(newSize, 10) || 25;
  window.orderListFilter.page = 1;
  fetchOrdersTable(tipeOrder);
}

function goOrderPage(tipeOrder, targetPage) {
  if (!window.orderListFilter) window.orderListFilter = { tipe: tipeOrder };
  window.orderListFilter.page = Math.max(1, parseInt(targetPage, 10) || 1);
  fetchOrdersTable(tipeOrder);
}

function resetOrderFilters(tipeOrder) {
  window.orderListFilter = {
    tipe: tipeOrder,
    datePreset: 'all',
    dateFrom: '',
    dateTo: '',
    pelanggan: '',
    platform: '',
    status: '',
    statusBayar: '',
    search: '',
    page: 1,
    pageSize: 25
  };
  loadOrdersView(document.getElementById('viewContainer'), tipeOrder);
}

function fetchOrdersTable(tipeOrder, search) {
  var f = (window.orderListFilter && window.orderListFilter.tipe === tipeOrder)
    ? window.orderListFilter
    : { tipe: tipeOrder, page: 1, pageSize: 25 };
  if (search !== undefined) {
    f.search = search;
  }
  var filter = {
    tipe: tipeOrder,
    search: f.search || '',
    dateFrom: f.dateFrom || '',
    dateTo: f.dateTo || '',
    pelanggan: f.pelanggan || '',
    platform: f.platform || '',
    status: f.status || '',
    statusBayar: f.statusBayar || '',
    page: f.page || 1,
    pageSize: f.pageSize || 25
  };

  callBackend('apiGetOrders', filter).then(function(res) {
    var box = document.getElementById('ordersTableBox');
    if (!box) return;
    var isMakloonList = (tipeOrder === 'Makloon');

    // Populate dropdown options (Pelanggan, Platform, Status Order) while keeping selected value
    var pelSel = document.getElementById('ordFilterPelanggan');
    if (pelSel && res && Array.isArray(res.customers)) {
      var curPel = f.pelanggan || '';
      pelSel.innerHTML = '<option value="">Semua Pelanggan (' + res.customers.length + ')</option>' +
        res.customers.map(function(c) {
          return '<option value="' + String(c).replace(/"/g, '&quot;') + '"' + (curPel === c ? ' selected' : '') + '>' + c + '</option>';
        }).join('');
    }
    var platSel = document.getElementById('ordFilterPlatform');
    if (platSel && res && Array.isArray(res.platforms)) {
      var curPlat = f.platform || '';
      platSel.innerHTML = '<option value="">Semua Platform</option>' +
        res.platforms.map(function(p) {
          return '<option value="' + String(p).replace(/"/g, '&quot;') + '"' + (curPlat === p ? ' selected' : '') + '>' + p + '</option>';
        }).join('');
    }
    var stSel = document.getElementById('ordFilterStatus');
    if (stSel && res && Array.isArray(res.statuses)) {
      var curSt = f.status || '';
      stSel.innerHTML = '<option value="">Semua Status</option>' +
        res.statuses.map(function(s) {
          return '<option value="' + String(s).replace(/"/g, '&quot;') + '"' + (curSt === s ? ' selected' : '') + '>' + s + '</option>';
        }).join('');
    }

    // Mini Summary Bar
    var sumBar = document.getElementById('ordersSummaryBar');
    if (sumBar && res && res.summary) {
      var sm = res.summary;
      sumBar.innerHTML =
        '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:6px 10px;">' +
          '<div style="font-size:10px;color:var(--text-muted);font-weight:700;">TOTAL ORDER</div>' +
          '<div style="font-size:15px;font-weight:800;color:#0f172a;">' + (sm.totalOrders || 0) + ' Order</div>' +
        '</div>' +
        '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:6px 10px;">' +
          '<div style="font-size:10px;color:var(--text-muted);font-weight:700;">TOTAL KUANTITAS</div>' +
          '<div style="font-size:15px;font-weight:800;color:#4338ca;">' + (sm.totalPcs || 0) + ' PCS</div>' +
        '</div>' +
        (!isMakloonList ?
          '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:6px 10px;">' +
            '<div style="font-size:10px;color:var(--text-muted);font-weight:700;">TOTAL TAGIHAN</div>' +
            '<div style="font-size:15px;font-weight:800;color:#059669;">Rp ' + (sm.totalTagihan || 0).toLocaleString('id-ID') + '</div>' +
          '</div>' +
          '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:6px 10px;">' +
            '<div style="font-size:10px;color:var(--text-muted);font-weight:700;">SISA BELUM LUNAS</div>' +
            '<div style="font-size:15px;font-weight:800;color:#dc2626;">Rp ' + (sm.totalSisa || 0).toLocaleString('id-ID') + '</div>' +
          '</div>' : '');
    }

    // Pagination Bar (Artees Pill Pagination)
    var pagBar = document.getElementById('ordersPaginationBar');
    var pag = (res && res.pagination) ? res.pagination : { page: 1, pageSize: 25, totalItems: 0, totalPages: 1 };
    var ordSizeEl = document.getElementById('ordPageSize');
    if (ordSizeEl) ordSizeEl.value = String(normalizeArteesPageSize(pag.pageSize));
    if (pagBar) {
      pagBar.innerHTML = buildArteesPaginationHtml({
        key: 'orders_' + tipeOrder,
        page: pag.page,
        pageSize: pag.pageSize,
        totalItems: pag.totalItems,
        totalPages: pag.totalPages,
        onChange: function(p, sz) {
          if (!window.orderListFilter) window.orderListFilter = { tipe: tipeOrder };
          window.orderListFilter.page = p;
          window.orderListFilter.pageSize = normalizeArteesPageSize(sz);
          var elSz = document.getElementById('ordPageSize');
          if (elSz) elSz.value = String(window.orderListFilter.pageSize);
          fetchOrdersTable(tipeOrder);
        }
      });
    }

    if (!res || !res.items || res.items.length === 0) {
      box.innerHTML = '<p style="padding: 24px; color: var(--text-muted); text-align:center;">Tidak ada pesanan yang cocok dengan filter.</p>';
      return;
    }

    var html = '<table class="data-table" style="font-size:12px;"><thead><tr>' +
      '<th>No. Order</th>' +
      '<th>Tgl & Deadline</th>' +
      '<th>' + (isMakloonList ? 'Klien / Brand' : 'Pelanggan') + '</th>' +
      (tipeOrder === 'Online' ? '<th>Platform / Penerima</th>' : (isMakloonList ? '<th>Layanan Makloon</th>' : '<th>Sumber Pesanan</th>')) +
      '<th>Jumlah</th>' +
      (isMakloonList ? '<th>Tagihan Meteran</th>' : '<th>Tagihan / Sisa</th><th>Status Bayar</th>') +
      '<th>Status Order</th>' +
      '<th>Aksi</th>' +
      '</tr></thead><tbody>';

    window.cachedOrdersList = res.items;
    var isAdminOrOwner = getStagePermissions().canSeeFinance;

    for (var i = 0; i < res.items.length; i++) {
      var it = res.items[i];
      html += '<tr>' +
        '<td class="cell-highlight" style="padding:7px 10px;">' + it.nomorOrder +
          (tipeOrder === 'Online' && it.nomorMarketplace && it.nomorMarketplace !== '-' ? '<br><small style="color:var(--text-muted);">MP: ' + it.nomorMarketplace + '</small>' : '') +
          ((tipeOrder === 'Offline' || isMakloonList) && it.akunToko && it.akunToko !== '-' ? '<br><small style="color:#4338ca;font-weight:700;">PO: ' + it.akunToko + '</small>' : '') +
        '</td>' +
        '<td style="padding:7px 10px;">' + it.tanggalOrder + '<br><small style="color:#dc2626;">DL: ' + it.deadline + '</small></td>' +
        '<td style="padding:7px 10px;"><strong>' + it.namaPelanggan + '</strong><br><small>' + it.nomorWa + '</small></td>' +
        '<td style="padding:7px 10px;">' + (tipeOrder === 'Online' ? (it.platform + ' - ' + it.akunToko) : (isMakloonList ? '<span class="status-pill" style="background:#fff7ed;color:#c2410c;border:1px solid #fed7aa;font-weight:700;">' + (it.jenisPesanan || it.sumberPesanan || 'Print + Press') + '</span>' : it.sumberPesanan)) + '</td>' +
        '<td style="padding:7px 10px;"><strong>' + it.totalPcs + ' PCS</strong></td>' +
        (isMakloonList
          ? '<td style="padding:7px 10px;"><span style="font-size:11px;color:var(--text-muted);">Diinput di Invoice Makloon</span></td>'
          : ('<td style="padding:7px 10px;">Rp ' + it.totalTagihan.toLocaleString('id-ID') + '<br><small style="color:' + (it.sisaTagihan > 0 ? '#dc2626' : '#16a34a') + '">Sisa: Rp ' + it.sisaTagihan.toLocaleString('id-ID') + '</small></td>' +
             '<td style="padding:7px 10px;"><span class="status-pill ' + (it.statusBayar === 'Lunas' ? 'success' : 'neutral') + '">' + it.statusBayar + '</span></td>')) +
        '<td style="padding:7px 10px;"><span class="status-pill sublim">' + it.statusOrder + '</span></td>' +
        '<td style="padding:7px 10px;">' +
          '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
            (!isMakloonList ? '<button class="btn btn-secondary btn-sm" onclick="openPaymentModal(\'' + it.orderId + '\', \'' + it.nomorOrder + '\', ' + it.sisaTagihan + ')">Bayar</button>' : '') +
            (!isMakloonList ? '<button class="btn btn-secondary btn-sm" onclick="openOrderDetailModal(\'' + it.orderId + '\', \'' + it.nomorOrder + '\')">Detail</button>' : '') +
            ((tipeOrder === 'Offline' || isMakloonList) ? '<button class="btn btn-secondary btn-sm" style="color:#0f766e;border-color:#99f6e4;background:#f0fdfa;font-weight:700;" onclick="openOrderJobsheetPDF(\'' + it.orderId + '\')">📄 Jobsheet PDF</button>' : '') +
            (isAdminOrOwner ? '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openEditOrderModal(\'' + it.orderId + '\')">Edit</button>' : '') +
            (!isMakloonList && isAdminOrOwner && it.statusOrder !== 'Retur' ? '<button class="btn btn-secondary btn-sm" style="color:#d97706;" onclick="openReturOrderModal(\'' + it.orderId + '\', \'' + String(it.nomorOrder || '').replace(/'/g, "\\'") + '\')" title="Tandai Retur Marketplace &amp; masukkan ke Stok Ready">↩️ Retur</button>' : '') +
            (isAdminOrOwner ? '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteOrder(\'' + it.orderId + '\', \'' + it.nomorOrder + '\')">Hapus</button>' : '') +
          '</div>' +
        '</td>' +
      '</tr>';
    }

    html += '</tbody></table>';
    box.innerHTML = html;
  });
}

function openReturOrderModal(orderId, nomorOrder) {
  var html =
    '<div class="modal-card" style="max-width:460px;">' +
      '<div class="modal-header">' +
        '<h3>↩️ Retur Order Marketplace: ' + nomorOrder + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px 12px;font-size:12px;color:#92400e;margin-bottom:12px;">' +
          'Order ini akan dikeluarkan dari <strong>Omzet &amp; Piutang</strong>, dan seluruh item bajunya otomatis masuk ke <strong>Stok Barang Jadi (Ex-Retur)</strong> di menu Stok &amp; Inventaris agar bisa dijual ulang.' +
        '</div>' +
        '<form onsubmit="handleConfirmReturOrder(event, \'' + orderId + '\')">' +
          '<div style="margin-bottom:10px;"><label style="font-size:12px;font-weight:600;">Alasan Retur *</label><input type="text" id="retOrderAlasan" class="input-control" style="width:100%;" required value="Retur Marketplace / COD Gagal" placeholder="Contoh: COD ditolak / Salah ukuran"></div>' +
          '<div style="margin-bottom:12px;"><label style="font-size:12px;font-weight:600;">Catatan Kondisi Barang</label><input type="text" id="retOrderCatatan" class="input-control" style="width:100%;" placeholder="Contoh: Kondisi baru, masih rapi"></div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;"><button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button><button type="submit" class="btn btn-primary" id="btnConfirmReturOrder">Konfirmasi Retur &amp; Masuk Stok</button></div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
}

function handleConfirmReturOrder(e, orderId) {
  e.preventDefault();
  var btn = document.getElementById('btnConfirmReturOrder');
  callBackend('apiReturOrder', {
    orderId: orderId,
    alasan: document.getElementById('retOrderAlasan').value,
    catatan: document.getElementById('retOrderCatatan').value
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadOrdersView(document.getElementById('viewContainer'), window.currentOrdersTabType || 'Online');
  });
}

function handleOrderSearch(tipeOrder) {
  var val = document.getElementById('orderSearchInput').value;
  if (!window.orderListFilter || window.orderListFilter.tipe !== tipeOrder) {
    window.orderListFilter = { tipe: tipeOrder, page: 1, pageSize: 25 };
  }
  window.orderListFilter.search = val;
  window.orderListFilter.page = 1;
  clearTimeout(window.orderSearchTimeout);
  window.orderSearchTimeout = setTimeout(function() {
    fetchOrdersTable(tipeOrder, val);
  }, 300);
}

// ============================================================================
// 2B. DATA PELANGGAN (CRM & REPEAT ORDER DATABASE)
// ============================================================================
function loadCustomersView(container) {
  container.innerHTML = 
    '<div class="content-card">' +
      '<div class="card-header">' +
        '<div>' +
          '<h3>Database Pelanggan Tetap (CRM)</h3>' +
          '<small style="color:var(--text-muted);">Kelola data pembeli & reseller untuk kemudahan repeat order harian tanpa ketik ulang</small>' +
        '</div>' +
        '<div class="card-toolbar">' +
          '<input type="text" id="custSearchInput" class="input-control search-input" placeholder="🔍 Cari Nama / No WA / Toko..." oninput="handleCustomerSearch()">' +
          '<button class="btn btn-primary" onclick="openCustomerModal()">' +
            '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Input Customer Baru' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="table-responsive" id="customersTableBox">' +
        '<p style="padding: 24px; color: var(--text-muted);"><span class="spinner"></span> Memuat database pelanggan...</p>' +
      '</div>' +
    '</div>';

  fetchCustomersTable();
}

window.crmFilter = window.crmFilter || { segment: 'all', platform: 'all', page: 1, pageSize: 25 };

function buildCrmWaUrl(rawWa, namaPelanggan) {
  var digits = String(rawWa || '').replace(/\D/g, '');
  if (digits.length < 7) return '';
  if (digits.indexOf('0') === 0) digits = '62' + digits.substring(1);
  else if (digits.indexOf('62') !== 0) digits = '62' + digits;
  var msg = encodeURIComponent('Halo Kak ' + (namaPelanggan || '') + ', dari ARTEES Printing & Konveksi nih. Ada rencana repeat order jersey lagi?');
  return 'https://wa.me/' + digits + '?text=' + msg;
}

function setCrmSegmentFilter(seg) {
  window.crmFilter.segment = seg || 'all';
  window.crmFilter.page = 1;
  renderCustomersTableContent();
}

function setCrmPlatformFilter(plat) {
  window.crmFilter.platform = plat || 'all';
  window.crmFilter.page = 1;
  renderCustomersTableContent();
}

function openCustomerHistoryModal(customerId) {
  var c = (window.customerMasterList || []).find(function(x) { return x.customerId === customerId; });
  if (!c) return;
  var orders = c.recentOrders || [];
  var rowsHtml = orders.length === 0
    ? '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px;">Belum ada riwayat order tercatat untuk pelanggan ini.</td></tr>'
    : orders.map(function(o) {
        return '<tr>' +
          '<td><strong>' + o.nomorOrder + '</strong></td>' +
          '<td>' + o.tanggal + '</td>' +
          '<td>' + o.tipeOrder + '</td>' +
          '<td style="text-align:center;"><strong>' + o.totalPcs + ' PCS</strong></td>' +
          '<td style="text-align:right;">Rp ' + (Number(o.totalTagihan) || 0).toLocaleString('id-ID') +
            (o.sisaTagihan > 0 ? '<br><small style="color:#dc2626;font-weight:700;">Sisa: Rp ' + Number(o.sisaTagihan).toLocaleString('id-ID') + '</small>' : '') +
          '</td>' +
          '<td><span class="status-pill neutral">' + o.statusOrder + '</span></td>' +
        '</tr>';
      }).join('');

  var modalHtml =
    '<div class="modal-header">' +
      '<h3>📜 Riwayat Order — ' + c.namaPelanggan + '</h3>' +
      '<button type="button" class="modal-close" onclick="closeModal()">&times;</button>' +
    '</div>' +
    '<div class="modal-body">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;padding:10px 12px;background:#f8fafc;border-radius:8px;border:1px solid var(--border-color);">' +
        '<div><strong>' + c.namaPelanggan + '</strong> <small style="color:var(--text-muted);">(' + (c.platformUtama || '-') + ')</small></div>' +
        '<div style="font-size:12px;">Total: <strong>' + c.totalOrder + 'x Order</strong> • <strong>' + (c.totalPcs || 0) + ' PCS</strong> • <strong>Rp ' + (Number(c.totalOmzet) || 0).toLocaleString('id-ID') + '</strong></div>' +
      '</div>' +
      '<div class="table-responsive"><table class="data-table" style="font-size:12px;">' +
        '<thead><tr><th>No. Order</th><th>Tanggal</th><th>Tipe</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Tagihan</th><th>Status</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table></div>' +
    '</div>' +
    '<div class="modal-footer">' +
      '<button type="button" class="btn btn-secondary" onclick="closeModal()">Tutup</button>' +
    '</div>';

  openModal(modalHtml);
}

function renderCustomersTableContent() {
  var box = document.getElementById('customersTableBox');
  if (!box) return;
  var list = window.customerMasterList || [];
  if (list.length === 0) {
    box.innerHTML = '<p style="padding: 24px; color: var(--text-muted);">Belum ada pelanggan terdaftar.</p>';
    return;
  }

  var cf = window.crmFilter || { segment: 'all', platform: 'all' };
  var canFin = getStagePermissions().canSeeFinance;
  var loyalCount = 0;
  var totalOmzet = 0;
  var totalPcs = 0;
  var dormantCount = 0;
  var platSet = {};

  for (var k = 0; k < list.length; k++) {
    var ck = list[k];
    if ((ck.totalOrder || 0) >= 2) loyalCount++;
    totalOmzet += (Number(ck.totalOmzet) || 0);
    totalPcs += (Number(ck.totalPcs) || 0);
    if (typeof ck.daysSinceLastOrder === 'number' && ck.daysSinceLastOrder > 30) dormantCount++;
    var pl = String(ck.platformUtama || '').trim();
    if (pl) platSet[pl] = true;
  }
  var platNames = Object.keys(platSet).sort();

  var filtered = list.filter(function(c) {
    if (cf.segment === 'loyal' && (c.totalOrder || 0) < 2) return false;
    if (cf.segment === 'followup' && !(typeof c.daysSinceLastOrder === 'number' && c.daysSinceLastOrder > 30)) return false;
    if (cf.segment === 'piutang' && !(c.totalPiutang > 0)) return false;
    if (cf.platform && cf.platform !== 'all' && String(c.platformUtama || '').trim().toLowerCase() !== cf.platform) return false;
    return true;
  });

  var kpiHtml =
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;padding:12px 16px 4px;">' +
      '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px 14px;">' +
        '<div style="font-size:11px;font-weight:700;color:#1d4ed8;">👥 TOTAL PELANGGAN</div>' +
        '<div style="font-size:18px;font-weight:800;color:#1e3a8a;margin-top:2px;">' + list.length + ' Pelanggan</div>' +
      '</div>' +
      '<div style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:10px 14px;">' +
        '<div style="font-size:11px;font-weight:700;color:#6d28d9;">🔁 LOYAL (REPEAT ≥ 2x)</div>' +
        '<div style="font-size:18px;font-weight:800;color:#4c1d95;margin-top:2px;">' + loyalCount + ' Pelanggan</div>' +
      '</div>' +
      (canFin ?
        '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:10px 14px;">' +
          '<div style="font-size:11px;font-weight:700;color:#15803d;">💰 OMZET & PCS CRM</div>' +
          '<div style="font-size:16px;font-weight:800;color:#166534;margin-top:2px;">Rp ' + totalOmzet.toLocaleString('id-ID') + ' <span style="font-size:11px;">(' + totalPcs + ' PCS)</span></div>' +
        '</div>'
        : '') +
      '<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:10px 14px;">' +
        '<div style="font-size:11px;font-weight:700;color:#c2410c;">⏳ PERLU FOLLOW-UP (>30H)</div>' +
        '<div style="font-size:18px;font-weight:800;color:#9a3412;margin-top:2px;">' + dormantCount + ' Pelanggan</div>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:10px 16px;border-bottom:1px solid var(--border-color);background:#f8fafc;margin-top:8px;">' +
      '<span style="font-size:11px;font-weight:700;color:var(--text-muted);">FILTER:</span>' +
      '<button class="floor-filter-pill ' + (cf.segment === 'all' ? 'active' : '') + '" onclick="setCrmSegmentFilter(\'all\')">Semua</button>' +
      '<button class="floor-filter-pill ' + (cf.segment === 'loyal' ? 'active' : '') + '" onclick="setCrmSegmentFilter(\'loyal\')">👑 VIP / Repeat</button>' +
      '<button class="floor-filter-pill ' + (cf.segment === 'followup' ? 'active' : '') + '" onclick="setCrmSegmentFilter(\'followup\')">⏳ Perlu Follow-Up</button>' +
      '<button class="floor-filter-pill ' + (cf.segment === 'piutang' ? 'active' : '') + '" onclick="setCrmSegmentFilter(\'piutang\')">💳 Ada Piutang</button>' +
      '<select class="select-control" style="font-size:11px;padding:4px 8px;height:28px;min-width:135px;" onchange="setCrmPlatformFilter(this.value)">' +
        '<option value="all"' + (cf.platform === 'all' ? ' selected' : '') + '>Semua Platform</option>' +
        platNames.map(function(p) {
          return '<option value="' + p.toLowerCase() + '"' + (cf.platform === p.toLowerCase() ? ' selected' : '') + '>' + p + '</option>';
        }).join('') +
      '</select>' +
      '<span style="margin-left:auto;font-size:11px;font-weight:700;color:var(--text-muted);">Menampilkan ' + filtered.length + ' dari ' + list.length + ' Pelanggan</span>' +
    '</div>';

  var html = kpiHtml + '<table class="data-table"><thead><tr>' +
    '<th>Nama Pelanggan / Tim</th>' +
    '<th>Nomor WhatsApp</th>' +
    '<th>Platform & Toko</th>' +
    '<th>Total Order & Nilai</th>' +
    '<th>Order Terakhir</th>' +
    '<th>Catatan Khusus</th>' +
    '<th>Aksi</th>' +
    '</tr></thead><tbody>';

  if (filtered.length === 0) {
    html += '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px;">Tidak ada pelanggan yang cocok dengan filter ini.</td></tr>';
  }

  var crmSlice = getClientPageSlice(filtered, cf);
  for (var i = 0; i < crmSlice.pageItems.length; i++) {
    var c = crmSlice.pageItems[i];
    var tierBadge = c.tier === 'VIP'
      ? '<span style="background:#fef3c7;color:#b45309;padding:2px 6px;border-radius:999px;font-size:10px;font-weight:800;margin-left:6px;">👑 VIP</span>'
      : (c.tier === 'REPEAT'
        ? '<span style="background:#ede9fe;color:#6d28d9;padding:2px 6px;border-radius:999px;font-size:10px;font-weight:800;margin-left:6px;">🔁 Repeat</span>'
        : '<span style="background:#f1f5f9;color:#475569;padding:2px 6px;border-radius:999px;font-size:10px;font-weight:700;margin-left:6px;">🆕 Baru</span>');
    var piutangBadge = (c.totalPiutang > 0 && canFin)
      ? '<div style="margin-top:3px;"><span style="background:#fee2e2;color:#dc2626;padding:2px 6px;border-radius:6px;font-size:10.5px;font-weight:700;">💳 Piutang: Rp ' + Number(c.totalPiutang).toLocaleString('id-ID') + '</span></div>'
      : '';
    var waUrl = buildCrmWaUrl(c.nomorWa, c.namaPelanggan);
    var followBadge = (typeof c.daysSinceLastOrder === 'number' && c.daysSinceLastOrder > 30)
      ? '<div style="margin-top:3px;"><span style="background:#ffedd5;color:#c2410c;padding:2px 6px;border-radius:6px;font-size:10px;font-weight:700;">⏳ Follow-Up (' + c.daysSinceLastOrder + 'h lalu)</span></div>'
      : (typeof c.daysSinceLastOrder === 'number' ? '<div style="font-size:11px;color:var(--text-muted);">(' + (c.daysSinceLastOrder === 0 ? 'Hari ini' : c.daysSinceLastOrder + ' hari lalu') + ')</div>' : '');

    html += '<tr>' +
      '<td><strong>' + c.namaPelanggan + '</strong>' + tierBadge + piutangBadge + '</td>' +
      '<td>' +
        '<div>' + (c.nomorWa || '-') + '</div>' +
        (waUrl ? '<a href="' + waUrl + '" target="_blank" rel="noopener" class="btn btn-secondary btn-sm" style="margin-top:3px;padding:2px 8px;font-size:10.5px;color:#15803d;border-color:#86efac;background:#f0fdf4;text-decoration:none;display:inline-block;">💬 Chat WA</a>' : '') +
      '</td>' +
      '<td>' +
        '<span class="status-pill ' + (c.platformUtama === 'Shopee' ? 'warning' : (c.platformUtama === 'TikTok Shop' ? 'neutral' : 'sublim')) + '">' + c.platformUtama + '</span>' +
        (c.akunToko && c.akunToko !== '-' ? '<div style="font-size:11px;color:var(--text-muted);margin-top:3px;">Toko: <strong>' + c.akunToko + '</strong></div>' : '') +
      '</td>' +
      '<td>' +
        '<strong>' + c.totalOrder + 'x Order</strong>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:2px;">' + (c.totalPcs || 0) + ' PCS' + (canFin && c.totalOmzet > 0 ? ' • <strong>Rp ' + Number(c.totalOmzet).toLocaleString('id-ID') + '</strong>' : '') + '</div>' +
      '</td>' +
      '<td><strong>' + (c.lastOrderDate || '-') + '</strong>' + followBadge + '</td>' +
      '<td>' + (c.catatan || '-') + '</td>' +
      '<td>' +
        '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
          '<button class="btn btn-secondary btn-sm" onclick="openCustomerHistoryModal(\'' + c.customerId + '\')">📜 Riwayat</button>' +
          (canFin ? '<button class="btn btn-secondary btn-sm" onclick="openOrderModalForCustomer(\'' + c.customerId + '\')">+ Order</button>' : '') +
          '<button class="btn btn-secondary btn-sm" onclick="openCustomerModal(\'' + c.customerId + '\')">Edit</button>' +
          '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteCustomer(\'' + c.customerId + '\', \'' + c.namaPelanggan.replace(/'/g, "\\'") + '\')">✕ Hapus</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }

  html += '</tbody></table>' +
    buildArteesPaginationHtml({
      key: 'customers',
      page: crmSlice.page,
      pageSize: crmSlice.pageSize,
      totalItems: crmSlice.totalItems,
      totalPages: crmSlice.totalPages,
      onChange: function(p, sz) {
        if (!window.crmFilter) window.crmFilter = {};
        window.crmFilter.page = p;
        window.crmFilter.pageSize = sz;
        renderCustomersTableContent();
      }
    });
  box.innerHTML = html;
  if (typeof updatePricelistSimulator === 'function') updatePricelistSimulator();
}

function fetchCustomersTable(query) {
  return callBackend('apiGetCustomers', query || '').then(function(res) {
    window.customerMasterList = (res && res.customers) ? res.customers : [];
    renderCustomersTableContent();
  });
}

function handleCustomerSearch() {
  var q = document.getElementById('custSearchInput').value;
  clearTimeout(window.custSearchTimer);
  window.custSearchTimer = setTimeout(function() {
    if (window.crmFilter) window.crmFilter.page = 1;
    fetchCustomersTable(q);
  }, 300);
}

function handleDeleteCustomer(customerId, nama) {
  if (confirm('Apakah Anda yakin ingin menghapus pelanggan "' + nama + '" dari database CRM?')) {
    callBackend('apiDeleteCustomer', customerId).then(function(res) {
      showToast(res.message, 'success');
      fetchCustomersTable();
    });
  }
}

function openCustomerModal(customerId) {
  var cust = null;
  if (customerId && window.customerMasterList) {
    cust = window.customerMasterList.find(function(x) { return x.customerId === customerId; });
  }

  var content = 
    '<div class="modal-card" style="max-width:500px;">' +
      '<div class="modal-header">' +
        '<h3>' + (cust ? 'Edit Data Pelanggan' : 'Input Pelanggan Baru') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form id="formCustomer" onsubmit="handleSaveCustomerSubmit(event, \'' + (customerId || '') + '\')">' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Nama Pelanggan / Tim *</label>' +
            '<input type="text" id="custModalNama" class="input-control" style="width:100%;" required value="' + (cust ? cust.namaPelanggan : '') + '">' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Nomor WhatsApp *</label>' +
            '<input type="text" id="custModalWa" class="input-control" style="width:100%;" required value="' + (cust ? cust.nomorWa : '') + '">' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Platform Utama</label>' +
              '<select id="custModalPlatform" class="select-control" style="width:100%;">' +
                '<option value="Shopee"' + (cust && cust.platformUtama === 'Shopee' ? ' selected' : '') + '>Shopee</option>' +
                '<option value="TikTok Shop"' + (cust && cust.platformUtama === 'TikTok Shop' ? ' selected' : '') + '>TikTok Shop</option>' +
                '<option value="Tokopedia"' + (cust && cust.platformUtama === 'Tokopedia' ? ' selected' : '') + '>Tokopedia</option>' +
                '<option value="Reseller Direct"' + (cust && cust.platformUtama === 'Reseller Direct' ? ' selected' : '') + '>Reseller Direct</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Akun Toko</label>' +
              '<input type="text" id="custModalAkun" class="input-control" style="width:100%;" value="' + (cust ? cust.akunToko : 'RISEON') + '">' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Alamat / Kota</label>' +
            '<input type="text" id="custModalAlamat" class="input-control" style="width:100%;" value="' + (cust ? cust.alamat : '') + '">' +
          '</div>' +
          '<div style="margin-bottom:16px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan Khusus (Reseller / Langganan)</label>' +
            '<input type="text" id="custModalCatatan" class="input-control" style="width:100%;" value="' + (cust ? cust.catatan : '') + '">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveCustSubmit">Simpan Pelanggan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';

  openModal(content);
}

function handleSaveCustomerSubmit(e, customerId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveCustSubmit');
  var payload = {
    customerId: customerId || '',
    namaPelanggan: document.getElementById('custModalNama').value,
    nomorWa: document.getElementById('custModalWa').value,
    platformUtama: document.getElementById('custModalPlatform').value,
    akunToko: document.getElementById('custModalAkun').value,
    alamat: document.getElementById('custModalAlamat').value,
    catatan: document.getElementById('custModalCatatan').value
  };

  callBackend('apiSaveCustomer', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    if (appState.currentTab === 'customers') {
      fetchCustomersTable();
    }
  });
}

function openOrderModalForCustomer(customerId) {
  var cust = window.customerMasterList ? window.customerMasterList.find(function(x) { return x.customerId === customerId; }) : null;
  openOrderModal('Online');
  if (cust) {
    setTimeout(function() {
      var elPel = document.getElementById('ordPelanggan');
      var elWa = document.getElementById('ordNoWa');
      var elPlat = document.getElementById('ordPlatform');
      var elAkun = document.getElementById('ordAkunToko');
      if (elPel) elPel.value = cust.namaPelanggan;
      if (elWa) elWa.value = cust.nomorWa;
      if (elPlat && cust.platformUtama) elPlat.value = cust.platformUtama;
      if (elAkun && cust.akunToko) elAkun.value = cust.akunToko;
    }, 200);
  }
}

// ============================================================================
// 3. LEMBAR KERJA PRODUKSI (MARKETPLACE & OFFLINE)
// Mengadopsi 100% Desain Referensi #1 (Online 5-Kolom) & #2 (Offline Multi-PO SPK)
// ============================================================================

window.productionActiveTab = window.productionActiveTab || 'online';
window.currentOfflinePO = window.currentOfflinePO || null;

function renderWsSopTickerHtml() {
  var text = 'PERIKSA SEBELUM PRINT \u2022 CEK SEBELUM PRESS \u2022 PASTIKAN JUMLAH SESUAI PESANAN \u2022 HINDARI KESALAHAN PRODUKSI \u2022 JANGAN ABAIKAN STANDAR QC \u2022';
  return '<div class="ws-sop-ticker-wrap" aria-label="Pengingat SOP Produksi">' +
    '<div class="ws-sop-ticker-track">' +
      '<span class="ws-sop-ticker-item">' + text + '</span>' +
      '<span class="ws-sop-ticker-item" aria-hidden="true">' + text + '</span>' +
    '</div>' +
  '</div>';
}

function switchWorksheetTab(tabName, poId) {
  window.productionActiveTab = tabName;
  if (poId) window.currentOfflinePO = poId;
  loadProductionWorksheetView(document.getElementById('viewContainer'));
}

function loadProductionWorksheetView(container) {
  if (window.productionActiveTab === 'offline') {
    loadProductionWorksheetOfflineView(container, window.currentOfflinePO);
    return;
  }

  // --- TAB 1: LEMBAR KERJA PRODUKSI ORDER ONLINE (MARKETPLACE) - GAMBAR REFERENSI #1 ---
  container.innerHTML = 
    // TOP NAVIGATION & TAB SWITCHER
    '<div class="ws-top-header">' +
      '<div class="ws-title-block">' +
        '<div class="ws-title-row">' +
          '<span class="badge-trend ws-badge-sys">ARTEES SYSTEM</span>' +
          '<h2 class="ws-main-title">LEMBAR KERJA PRODUKSI — ORDER ONLINE (MARKETPLACE)</h2>' +
          '<span class="badge-trend ws-badge-term">Terminal Sublimasi #Floor-02</span>' +
        '</div>' +
        '<p class="ws-sub-desc">Antrean Otomatis Shopee, TikTok Shop & Reseller Digital • Terhubung Database Google Sheets</p>' +
      '</div>' +
      '<div class="ws-tab-switcher">' +
        '<button class="btn ' + (window.productionActiveTab === 'online' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="switchWorksheetTab(\'online\')">' +
          '<svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z"/></svg> Tab 1: Pesanan Online' +
        '</button>' +
        '<button class="btn ' + (window.productionActiveTab === 'offline' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="switchWorksheetTab(\'offline\')">' +
          '<svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg> Tab 2: Pesanan Offline Custom' +
        '</button>' +
      '</div>' +
    '</div>' +

    // SUB-HEADER: INFINITE SOP RUNNING TEXT
    renderWsSopTickerHtml() +

    // 5 KARTU KPI ANTAR-PRODUKSI SEJAJAR (INTERACTIVE CLICKABLE FILTER TABS)
    '<div class="kpi-floor-grid" id="kpiFloorBox">' +
      '<div class="kpi-floor-card kpi-blue"><div class="kpi-floor-title">Memuat data...</div></div>' +
    '</div>' +

    // JUDUL TANGGAL OTOMATIS (CENTER, BOLD, WARNA MENYALA, UNDERLINE)
    '<div id="wsOnlineDateBanner" style="text-align:center;margin:14px 0 12px;">' +
      '<span id="wsOnlineDateTitle" style="display:inline-block;font-size:20px;font-weight:900;color:#ff1e42;text-decoration:underline;text-underline-offset:6px;text-decoration-thickness:3px;letter-spacing:0.6px;text-shadow:0 0 12px rgba(255,30,66,0.22);">ORDER ONLINE</span>' +
    '</div>' +

    // TOOLBAR FILTER LENGKAP: REAL-TIME SEARCH, TANGGAL, CHANNEL, & TIPE ORDER
    '<div class="content-card" style="margin-bottom:16px;padding:14px 16px;">' +
      // Baris 1: Pencarian Cepat + Tombol Aksi
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:12px;">' +
        '<div style="display:flex;align-items:center;gap:10px;flex:1;min-width:200px;width:100%;">' +
          '<input type="text" id="floorSearchInput" class="input-control" style="flex:1;" placeholder="🔍 Cari No Resi, No Order, Nama Pelanggan, atau Nameset..." oninput="handleFloorSearch()">' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          ((getStagePermissions().canQc || getStagePermissions().canPacking) ?
            '<button class="btn btn-primary btn-sm" onclick="switchTab(\'suratJalan\')">' +
              '<svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M19 8H5c-1.66 0-3 1.34-3 3v6h4v4h12v-4h4v-6c0-1.66-1.34-3-3-3zm-3 11H8v-5h8v5zm3-7c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1zm-1-9H6v4h12V3z"/></svg> Surat Jalan Konveksi' +
            '</button>' : ''
          ) +
          (getStagePermissions().canSeeFinance ? '<button class="btn btn-secondary btn-sm" onclick="openOrderModal(\'Online\')">+ Order Baru</button>' : '') +
        '</div>' +
      '</div>' +

      // Baris 2: Filter Per Tanggal, Filter Channel, dan Filter Tipe
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;padding-top:10px;border-top:1px solid #f1f5f9;">' +
        '<div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">' +
          // Filter Tanggal (Dropdown, Default: Hari Ini)
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<span style="font-size:11px;font-weight:700;color:var(--text-muted);letter-spacing:0.3px;">📅 TANGGAL:</span>' +
            '<select id="floorDateSelect" class="select-control" style="min-width:135px;padding:3px 8px;font-size:11px;height:28px;" onchange="setFloorDateFilter(this.value)">' +
              '<option value="today" selected>Hari Ini</option>' +
              '<option value="yesterday">Kemarin</option>' +
              '<option value="7days">7 Hari Terakhir</option>' +
              '<option value="all">Semua Tanggal</option>' +
              '<option value="custom">Pilih Tanggal...</option>' +
            '</select>' +
            '<input type="date" id="floorDateCustom" class="input-control" style="display:none;width:130px;padding:2px 8px;font-size:11px;height:28px;" onchange="handleFloorCustomDate(this.value)" title="Pilih Tanggal Manual">' +
          '</div>' +

          // Filter Customer Dinamis Per Tanggal & Tipe (Dropdown)
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<span style="font-size:11px;font-weight:700;color:var(--text-muted);letter-spacing:0.3px;">👤 CUSTOMER:</span>' +
            '<select id="floorCustomerFilter" class="select-control" style="min-width:165px;max-width:220px;padding:3px 8px;font-size:11px;height:28px;" onchange="setFloorCustomerFilter(this.value)">' +
              '<option value="all">Semua Customer</option>' +
            '</select>' +
          '</div>' +

          // Filter Tipe Order (Dropdown: Order Online / Order Offline)
          '<div style="display:flex;align-items:center;gap:6px;">' +
            '<span style="font-size:11px;font-weight:700;color:var(--text-muted);letter-spacing:0.3px;">📦 TIPE:</span>' +
            '<select id="floorTypeSelect" class="select-control" style="min-width:135px;padding:3px 8px;font-size:11px;height:28px;" onchange="setFloorTypeFilter(this.value)">' +
              '<option value="Online" selected>Order Online</option>' +
              '<option value="Offline">Order Offline</option>' +
              ((getStagePermissions().canSeeFinance || getStagePermissions().canQc || getStagePermissions().canSublim || getStagePermissions().canCutting) ? '<option value="Makloon">Order Makloon</option>' : '') +
              '<option value="all">Semua Tipe</option>' +
            '</select>' +
          '</div>' +
        '</div>' +

        // Counter & Reset
        '<div style="display:flex;align-items:center;gap:12px;">' +
          '<span id="floorCounterText" style="font-size:11px;font-weight:700;color:var(--text-main);">Memuat...</span>' +
          '<button class="btn btn-secondary btn-sm" style="font-size:10px;padding:3px 8px;" onclick="resetAllFloorFilters()">Reset Filter ↺</button>' +
        '</div>' +
      '</div>' +
    '</div>' +

    // BULK ACTION BAR (WORKSHEET ONLINE)
    (function() {
      var perms = getStagePermissions();
      var canAnyWsBulk = perms.canSublim || perms.canQc || perms.canPacking;
      if (!canAnyWsBulk) return '';
      return '<div id="floorBulkActionBar" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;padding:10px 14px;background:#f8fafc;border:1px solid var(--border-color);border-radius:10px;">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '<label style="display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;cursor:pointer;margin:0;color:var(--text-main);">' +
            '<input type="checkbox" id="wsFloorChkAll" onchange="toggleAllFloorCards(this.checked)" style="width:17px;height:17px;cursor:pointer;">' +
            '<span>Centang Semua di Halaman Ini</span>' +
          '</label>' +
          '<span id="wsFloorSelCount" style="font-size:11.5px;font-weight:700;color:var(--primary);background:#eef2ff;padding:2px 9px;border-radius:999px;">0 dipilih</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
          (perms.canSublim ? '<button type="button" class="btn btn-sm ws-floor-bulk-btn" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;font-weight:700;" disabled onclick="handleBulkFloorAction(this, \'desain\')">🎨 DESAIN OK</button>' : '') +
          (perms.canSublim ? '<button type="button" class="btn btn-sm ws-floor-bulk-btn" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;font-weight:700;" disabled onclick="handleBulkFloorAction(this, \'sublim\')">🖨️ SUBLIM OK</button>' : '') +
          (perms.canQc ? '<button type="button" class="btn btn-sm ws-floor-bulk-btn" style="background:#fef2f2;color:#b91c1c;border:1px solid #fca5a5;font-weight:700;" disabled onclick="handleBulkFloorAction(this, \'qc\')">🔍 QC OK</button>' : '') +
          (perms.canPacking ? '<button type="button" class="btn btn-sm ws-floor-bulk-btn" style="background:#eef2ff;color:#4338ca;border:1px solid #a5b4fc;font-weight:700;" disabled onclick="handleBulkFloorAction(this, \'kirim\')">📦 KIRIM OK</button>' : '') +
        '</div>' +
      '</div>';
    })() +

    // 5-COLUMN FLOOR KANBAN CARD GRID CONTAINER
    '<div id="floorCardsContainer">' +
      '<p style="padding:36px;text-align:center;color:var(--text-muted);"><span class="spinner"></span> Memuat antrean lantai produksi berfoto...</p>' +
    '</div>' +
    '<div id="floorPaginationBar"></div>' +

    // FOOTER LANTAI PRODUKSI
    '<div style="display:flex;justify-content:flex-end;align-items:center;flex-wrap:wrap;gap:12px;padding:14px 0;font-size:11px;color:var(--text-muted);border-top:1px solid var(--border-color);margin-top:20px;">' +
      '<a href="#" onclick="switchWorksheetTab(\'online\'); return false;" style="color:var(--primary);font-weight:700;text-decoration:none;">Muat Ulang Data ↺</a>' +
    '</div>';

  var prevFloorPageSize = (window.floorFilter && window.floorFilter.pageSize) ? normalizeArteesPageSize(window.floorFilter.pageSize) : 25;
  window.floorFilter = {
    stage: 'all',
    date: 'today',
    customDate: '',
    customer: 'all',
    type: 'Online',
    search: '',
    page: 1,
    pageSize: prevFloorPageSize
  };

  if (window.pendingFloorFilter) {
    var pf = window.pendingFloorFilter;
    window.pendingFloorFilter = null;
    if (pf.stage) window.floorFilter.stage = pf.stage;
    if (pf.date) window.floorFilter.date = pf.date;
    if (pf.type) window.floorFilter.type = pf.type;
    var fDateEl = document.getElementById('floorDateSelect');
    var fTypeEl = document.getElementById('floorTypeSelect');
    if (fDateEl) fDateEl.value = window.floorFilter.date;
    if (fTypeEl) fTypeEl.value = window.floorFilter.type;
  }

  callBackend('apiGetProductionWorksheet', {}).then(function(res) {
    if (!res) return;
    window.rawFloorOrders = res.orders || [];
    window.rawFloorKPI = res.kpi || res.summary;
    if (res.syncSeq && typeof recordInitialRealtimeSeq === 'function') {
      recordInitialRealtimeSeq('artees:ws:online', res.syncSeq);
    }
    applyFloorFilters();
  });
}

function renderFloorKPI(k) {
  var box = document.getElementById('kpiFloorBox');
  if (!box || !k) return;

  var totOrd = k.totalOrders !== undefined ? k.totalOrders : (k.totalAktif || 0);
  var totPcs = k.totalPcs || 0;
  var bSubOrd = k.belumSublimOrders !== undefined ? k.belumSublimOrders : (k.belumSublim || 0);
  var bSubPcs = k.belumSublimPcs || 0;
  var bQcOrd = k.belumQcOrders !== undefined ? k.belumQcOrders : 0;
  var bQcPcs = k.belumQcPcs || 0;
  var sKirimOrd = k.siapKirimOrders !== undefined ? k.siapKirimOrders : 0;
  var sKirimPcs = k.siapKirimPcs || 0;
  var dlOrd = k.deadlineOrders !== undefined ? k.deadlineOrders : 0;
  var dlPcs = k.deadlinePcs || 0;

  var curStage = (window.floorFilter && window.floorFilter.stage) ? window.floorFilter.stage : 'all';

  box.innerHTML = 
    '<div class="kpi-floor-card kpi-blue clickable ' + (curStage === 'all' ? 'active' : '') + '" onclick="setFloorStageFilter(\'all\')" title="Klik untuk filter semua pesanan aktif">' +
      '<div class="kpi-floor-header">' +
        '<span class="kpi-floor-title">TOTAL PESANAN ' + (curStage === 'all' ? '<span class="kpi-active-indicator">● DILIHAT</span>' : '') + '</span>' +
        '<span class="kpi-floor-badge" style="background:#dbeafe;color:#1e40af;">AKTIF</span>' +
      '</div>' +
      '<div class="kpi-floor-val">' + totOrd + ' <small>Pesanan / ' + totPcs + ' Pcs</small></div>' +
      '<div class="kpi-floor-sub">Semua antrean aktif • <em>Klik filter</em></div>' +
    '</div>' +

    '<div class="kpi-floor-card kpi-orange clickable ' + (curStage === 'sublim' ? 'active' : '') + '" onclick="setFloorStageFilter(\'sublim\')" title="Klik untuk filter pesanan belum sublim">' +
      '<div class="kpi-floor-header">' +
        '<span class="kpi-floor-title">BELUM SUBLIM ' + (curStage === 'sublim' ? '<span class="kpi-active-indicator">● DILIHAT</span>' : '') + '</span>' +
        '<span class="kpi-floor-badge" style="background:#ffedd5;color:#c2410c;">PRIORITAS</span>' +
      '</div>' +
      '<div class="kpi-floor-val" style="color:#ea580c;">' + bSubOrd + ' <small>Pesanan (' + bSubPcs + ' Pcs)</small></div>' +
      '<div class="kpi-floor-sub">● Antrean Cetak Paper • <em>Klik filter</em></div>' +
    '</div>' +

    '<div class="kpi-floor-card kpi-red clickable ' + (curStage === 'qc' ? 'active' : '') + '" onclick="setFloorStageFilter(\'qc\')" title="Klik untuk filter pesanan dalam proses QC/Jahit">' +
      '<div class="kpi-floor-header">' +
        '<span class="kpi-floor-title">BELUM QC / JAHIT ' + (curStage === 'qc' ? '<span class="kpi-active-indicator">● DILIHAT</span>' : '') + '</span>' +
        '<span class="kpi-floor-badge" style="background:#fee2e2;color:#b91c1c;">STAGE 2</span>' +
      '</div>' +
      '<div class="kpi-floor-val" style="color:#dc2626;">' + bQcOrd + ' <small>Pesanan (' + bQcPcs + ' Pcs)</small></div>' +
      '<div class="kpi-floor-sub">Dalam Proses Press • <em>Klik filter</em></div>' +
    '</div>' +

    '<div class="kpi-floor-card kpi-purple clickable ' + (curStage === 'kirim' ? 'active' : '') + '" onclick="setFloorStageFilter(\'kirim\')" title="Klik untuk filter pesanan siap kirim">' +
      '<div class="kpi-floor-header">' +
        '<span class="kpi-floor-title">SIAP KIRIM ' + (curStage === 'kirim' ? '<span class="kpi-active-indicator">● DILIHAT</span>' : '') + '</span>' +
        '<span class="kpi-floor-badge" style="background:#f3e8ff;color:#7e22ce;">PICKUP EXP</span>' +
      '</div>' +
      '<div class="kpi-floor-val" style="color:#7c3aed;">' + sKirimOrd + ' <small>Pesanan (' + sKirimPcs + ' Pcs)</small></div>' +
      '<div class="kpi-floor-sub">Packing Polymailer • <em>Klik filter</em></div>' +
    '</div>' +

    '<div class="kpi-floor-card kpi-amber clickable ' + (curStage === 'deadline' ? 'active' : '') + '" onclick="setFloorStageFilter(\'deadline\')" title="Klik untuk filter pesanan perhatian deadline">' +
      '<div class="kpi-floor-header">' +
        '<span class="kpi-floor-title">PERHATIAN DEADLINE ' + (curStage === 'deadline' ? '<span class="kpi-active-indicator">● DILIHAT</span>' : '') + '</span>' +
        '<span class="kpi-floor-badge" style="background:#fef3c7;color:#b45309;">DEADLINE</span>' +
      '</div>' +
      '<div class="kpi-floor-val" style="color:' + (dlOrd > 0 ? '#d97706' : '#16a34a') + ';">' + dlOrd + ' <small>Pesanan (' + dlPcs + ' Pcs)</small></div>' +
      '<div class="kpi-floor-sub">Jatuh tempo hari ini / lewat • <em>Klik filter</em></div>' +
    '</div>';
}

function recalculateFloorKPIDynamically(sourceOrders) {
  var orders = sourceOrders || window.rawFloorOrders;
  if (!orders) return;

  var totOrd = 0;
  var totPcs = 0;
  var bSubOrd = 0;
  var bSubPcs = 0;
  var bQcOrd = 0;
  var bQcPcs = 0;
  var sKirimOrd = 0;
  var sKirimPcs = 0;
  var selOrd = 0;
  var selPcs = 0;
  var dlOrd = 0;
  var dlPcs = 0;
  var todayStr = getYMDOffset(0);

  for (var i = 0; i < orders.length; i++) {
    var o = orders[i];
    if (o.statusOrder === 'Dibatalkan') continue;

    var pcs = parseInt(o.totalPcs, 10) || 1;
    totOrd++;
    totPcs += pcs;

    var isShipped = (o.statusOrder === 'Dikirim' || o.statusOrder === 'Selesai');
    var isSublimOk = (o.sublim && o.sublim.status === 'Selesai');
    var qcPcs = (o.qc && parseInt(o.qc.siapJahit, 10)) || 0;
    var isQcOk = (qcPcs >= pcs) || (o.konveksi && o.konveksi.totalKembali >= pcs);

    if (o.itemProgressSummary && o.itemProgressSummary.hasProgress) {
      if (o.itemProgressSummary.packingCount >= pcs && pcs > 0) isShipped = true;
      else if (o.itemProgressSummary.qcCount >= pcs && pcs > 0) isQcOk = true;
      else if (o.itemProgressSummary.sublimCount >= pcs && pcs > 0) isSublimOk = true;
    }

    if (isShipped) {
      selOrd++;
      selPcs += pcs;
    } else {
      var dlStr = parseDateYMD(o.deadline || '');
      if (dlStr && dlStr <= todayStr) {
        dlOrd++;
        dlPcs += pcs;
      }
      if (isQcOk) {
        sKirimOrd++;
        sKirimPcs += pcs;
      } else if (isSublimOk) {
        bQcOrd++;
        bQcPcs += pcs;
      } else {
        bSubOrd++;
        bSubPcs += pcs;
      }
    }
  }

  // Sinkronkan KPI PERHATIAN DEADLINE lintas semua tanggal & semua tipe (sama persis dengan Dashboard untuk semua role)
  dlOrd = 0;
  dlPcs = 0;
  var allForDeadline = window.rawFloorOrders || orders;
  for (var di = 0; di < allForDeadline.length; di++) {
    var dOrd = allForDeadline[di];
    if (dOrd.statusOrder === 'Dibatalkan') continue;
    if (dOrd.statusOrder === 'Dikirim' || dOrd.statusOrder === 'Selesai') continue;
    var dStr = parseDateYMD(dOrd.deadline || '');
    if (dStr && dStr <= todayStr) {
      dlOrd++;
      dlPcs += (parseInt(dOrd.totalPcs, 10) || 1);
    }
  }

  window.rawFloorKPI = {
    totalOrders: totOrd,
    totalPcs: totPcs,
    belumSublimOrders: bSubOrd,
    belumSublimPcs: bSubPcs,
    belumQcOrders: bQcOrd,
    belumQcPcs: bQcPcs,
    siapKirimOrders: sKirimOrd,
    siapKirimPcs: sKirimPcs,
    selesaiOrders: selOrd,
    selesaiPcs: selPcs,
    deadlineOrders: dlOrd,
    deadlinePcs: dlPcs
  };

  renderFloorKPI(window.rawFloorKPI);
}

function isRealOnlineNameset(ns, itemModel) {
  if (!ns || !ns.namaPemain) return false;
  var np = String(ns.namaPemain || '').trim();
  if (!np || np === '-') return false;
  var no = String(ns.nomorPunggung || '').trim();
  if (no === '-' || no === '') {
    var mdl = String(itemModel || '').trim();
    if (mdl && (np === mdl || np.indexOf(mdl + ' #') === 0)) return false;
    if (np === 'Jersey Custom' || np.indexOf('Jersey Custom #') === 0) return false;
  }
  return true;
}

function renderFloorCardsGrid(orders) {
  var container = document.getElementById('floorCardsContainer');
  if (!container) return;

  if (orders.length === 0) {
    container.innerHTML = '<p style="padding:36px;text-align:center;color:var(--text-muted);">Tidak ada antrean pesanan aktif yang cocok dengan filter yang dipilih.</p>';
    return;
  }

  var html = '<div class="floor-grid-5">';

  for (var i = 0; i < orders.length; i++) {
    var ord = orders[i];
    var itemDet = ord.itemDetail || {};
    var photoUrl = itemDet.fotoDepan || '';

    var platformTag = (ord.platform || 'SHOPEE').toUpperCase();
    var platformClass = 'channel-shopee';
    if (platformTag.indexOf('TIKTOK') !== -1) platformClass = 'channel-tiktok';
    else if (platformTag.indexOf('RESELLER') !== -1 || ord.tipeOrder === 'Offline') platformClass = 'channel-reseller';

    var subActive = (ord.sublim && ord.sublim.status === 'Selesai');
    var qcActive = (ord.qc && ord.qc.siapJahit > 0);
    var kirimActive = (ord.statusOrder === 'Dikirim' || ord.statusOrder === 'Selesai');

    // Nameset murni dari data server (untuk Online kosong jika tidak diisi; Offline tetap seperti semula)
    var isOnlineOrd = (ord.tipeOrder === 'Online');
    var showNamesetBox = true;
    var namesetTxt = 'Polos / Tanpa Nameset';
    if (isOnlineOrd) {
      if (isRealOnlineNameset(ord.firstNameset, itemDet && itemDet.namaModel)) {
        namesetTxt = ord.firstNameset.namaPemain + ' • ' + (ord.firstNameset.nomorPunggung || '-');
      } else {
        showNamesetBox = false;
      }
    } else if (ord.firstNameset && ord.firstNameset.namaPemain) {
      namesetTxt = ord.firstNameset.namaPemain + ' • ' + (ord.firstNameset.nomorPunggung || '-');
    }

    // Group Order Card Variant (Hanya jika > 1 PCS atau multi item, dan bukan Makloon — Makloon memakai kartu khusus tanpa bar)
    var isMakloonOrd = (ord.tipeOrder === 'Makloon');
    var isGroup = !isMakloonOrd && (ord.totalPcs > 1 || (ord.allItems && ord.allItems.length > 1));

    if (isGroup) {
      var allIt = ord.allItems || [];
      var p1 = (allIt[0] && allIt[0].fotoDepan) ? allIt[0].fotoDepan : photoUrl;
      var p2 = (allIt[1] && allIt[1].fotoDepan) ? allIt[1].fotoDepan : '';
      var p3 = (allIt[2] && allIt[2].fotoDepan) ? allIt[2].fotoDepan : (itemDet.fotoKerah || '');
      var extraDesain = Math.max(0, ord.totalPcs - 3);

      var subPcs = (ord.itemProgressSummary && ord.itemProgressSummary.hasProgress)
        ? ord.itemProgressSummary.sublimCount
        : ((ord.sublim && ord.sublim.status === 'Selesai') ? ord.totalPcs : 0);
      var qcPcs = (ord.itemProgressSummary && ord.itemProgressSummary.hasProgress)
        ? ord.itemProgressSummary.qcCount
        : ((ord.qc && ord.qc.siapJahit > 0) ? Math.min(ord.totalPcs, ord.qc.siapJahit) : 0);
      var kirimPcs = (ord.itemProgressSummary && ord.itemProgressSummary.hasProgress)
        ? ord.itemProgressSummary.packingCount
        : ((ord.statusOrder === 'Dikirim' || ord.statusOrder === 'Selesai') ? ord.totalPcs : 0);

      var subPct = ord.totalPcs > 0 ? Math.min(100, Math.round((subPcs / ord.totalPcs) * 100)) : 0;
      var qcPct = ord.totalPcs > 0 ? Math.min(100, Math.round((qcPcs / ord.totalPcs) * 100)) : 0;
      var kirimPct = ord.totalPcs > 0 ? Math.min(100, Math.round((kirimPcs / ord.totalPcs) * 100)) : 0;

      var renderMiniImg = function(url, lbl) {
        return url
          ? buildArteesImgTag(url, lbl, 'w480', 'onclick="openLightbox(\'' + url + '\', \'' + lbl + ': ' + ord.nomorOrder + '\')"')
          : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#f1f5f9;color:#94a3b8;font-size:9px;text-align:center;">Belum<br>Foto</div>';
      };

      html += 
        '<div class="floor-card" style="border:2px solid #c7d2fe;background:#fbfbfe;">' +
          '<div class="floor-card-img-box">' +
            (p1 ? buildArteesImgTag(p1, 'Desain Utama', 'w480', 'onclick="openLightbox(\'' + p1 + '\', \'Desain Utama: ' + ord.nomorOrder + '\')"') : '<div style="color:#94a3b8;font-size:12px;">Belum ada foto</div>') +
            '<span class="channel-tag" style="background:#ea580c;">' + platformTag + ' TIM</span>' +
            '<button class="btn-card-zoom" onclick="openOrderDetailModal(\'' + ord.orderId + '\', \'' + ord.nomorOrder + '\')">👁 Detail</button>' +
          '</div>' +
          '<div class="floor-card-meta">' +
            '<span class="floor-card-code">' + ord.nomorOrder + '</span>' +
            '<span class="floor-card-badge" style="background:#e0e7ff;color:#4338ca;font-weight:700;">Group Order</span>' +
          '</div>' +
          '<div class="floor-card-cust">' + ord.namaPelanggan + '</div>' +
          (ord.tipeOrder === 'Online' && ord.akunToko && ord.akunToko !== '-' ? '<div style="font-size:12px;font-weight:800;color:#ef4444;margin:2px 0 4px;">Penerima: ' + ord.akunToko + '</div>' : (ord.tipeOrder === 'Offline' && ord.akunToko && ord.akunToko !== '-' ? '<div style="font-size:12px;font-weight:800;color:#4338ca;margin:2px 0 4px;">PO: ' + ord.akunToko + '</div>' : '')) +
          '<div class="floor-card-desc">' + (itemDet.namaModel || 'Jersey Custom (' + ord.totalPcs + ' Item)') + '</div>' +

          // Progress Bars Kuantitas
          '<div style="font-size:10px;margin:8px 0;background:#fff;padding:8px;border-radius:6px;border:1px solid #e2e8f0;">' +
            '<div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span style="color:#ea580c;font-weight:700;">Sublim: ' + subPcs + '/' + ord.totalPcs + ' Pcs</span><span>' + subPct + '%</span></div>' +
            '<div style="width:100%;height:4px;background:#ffedd5;border-radius:2px;overflow:hidden;margin-bottom:6px;"><div style="width:' + subPct + '%;height:100%;background:#ea580c;"></div></div>' +
            '<div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span style="color:#dc2626;font-weight:700;">QC Jahit: ' + qcPcs + '/' + ord.totalPcs + ' Pcs</span><span>' + qcPct + '%</span></div>' +
            '<div style="width:100%;height:4px;background:#fee2e2;border-radius:2px;overflow:hidden;margin-bottom:6px;"><div style="width:' + qcPct + '%;height:100%;background:#dc2626;"></div></div>' +
            '<div style="display:flex;justify-content:space-between;margin-bottom:2px;"><span style="color:#7c3aed;font-weight:700;">Kirim: ' + kirimPcs + '/' + ord.totalPcs + ' Pcs</span><span>' + kirimPct + '%</span></div>' +
            '<div style="width:100%;height:4px;background:#f3e8ff;border-radius:2px;overflow:hidden;"><div style="width:' + kirimPct + '%;height:100%;background:#7c3aed;"></div></div>' +
          '</div>' +

          '<button class="btn btn-primary btn-sm" style="width:100%;margin-top:6px;font-size:11px;background:#1e1b4b;" onclick="openOrderDetailModal(\'' + ord.orderId + '\', \'' + ord.nomorOrder + '\')">' +
            '🗂 Buka Rincian Grup (' + ord.totalPcs + ' Item)' +
          '</button>' +
        '</div>';
      continue;
    }

    // Normal 1-Pcs / Regular Order Card
    var canCardBulkCheck = (function() {
      var p = getStagePermissions();
      return (p.canSublim || p.canQc || p.canPacking);
    })();
    html += 
      '<div class="floor-card">' +
        '<div class="floor-card-img-box">' +
          (photoUrl ? buildArteesImgTag(photoUrl, 'Mockup', 'w480') : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:11px;">Belum Ada Foto</div>') +
          '<span class="channel-tag ' + platformClass + '">' + platformTag + '</span>' +
          (photoUrl ? '<button class="btn-card-zoom" onclick="openLightbox(\'' + photoUrl + '\', \'Jersey ' + ord.nomorOrder + '\')">🔍 Zoom</button>' : '<button class="btn-card-zoom" onclick="openOrderDetailModal(\'' + ord.orderId + '\', \'' + ord.nomorOrder + '\')">👁 Detail</button>') +
        '</div>' +
        '<div class="floor-card-meta">' +
          '<span style="display:flex;align-items:center;gap:6px;min-width:0;">' +
            (canCardBulkCheck ? '<input type="checkbox" class="ws-floor-chk" data-ord-id="' + escExcelHtml_(ord.orderId) + '" onchange="syncFloorBulkBarState()" style="width:16px;height:16px;cursor:pointer;margin:0;flex-shrink:0;" title="Pilih order untuk aksi massal">' : '') +
            '<span class="floor-card-code">' + ord.nomorOrder + '</span>' +
          '</span>' +
          '<span class="floor-card-badge">' + (ord.statusOrder || 'Siap Produksi') + '</span>' +
        '</div>' +
        '<div class="floor-card-cust">' + ord.namaPelanggan + '</div>' +
        (ord.tipeOrder === 'Online' && ord.akunToko && ord.akunToko !== '-' ? '<div style="font-size:12px;font-weight:800;color:#ef4444;margin:2px 0 4px;">Penerima: ' + ord.akunToko + '</div>' : ((ord.tipeOrder === 'Offline' || isMakloonOrd) && ord.akunToko && ord.akunToko !== '-' ? '<div style="font-size:12px;font-weight:800;color:#4338ca;margin:2px 0 4px;">PO: ' + ord.akunToko + '</div>' : '')) +
        '<div class="floor-card-desc">' + (isMakloonOrd ? ('<span style="display:inline-block;padding:2px 6px;border-radius:4px;background:#fff7ed;color:#c2410c;font-weight:700;font-size:10px;margin-right:4px;">' + (ord.jenisPesanan || ord.sumberPesanan || 'Print + Press') + '</span>') : '') + (itemDet.namaModel || 'Jersey Custom') + (isMakloonOrd && itemDet.materialKain && itemDet.materialKain !== '-' ? (' • <span style="color:#0f766e;font-weight:700;">' + itemDet.materialKain + '</span>') : '') + (isMakloonOrd && ord.allItems && ord.allItems.length > 1 ? (' +' + (ord.allItems.length - 1) + ' item') : '') + '</div>' +
        '<div class="floor-card-specs">' +
          '<span>Ukuran: <strong>' + (itemDet.ukuran && itemDet.ukuran !== '{}' ? itemDet.ukuran : 'Standar') + '</strong></span>' +
          '<span class="floor-card-qty-badge">' + ord.totalPcs + ' Pcs</span>' +
        '</div>' +
        (isMakloonOrd ? '<button type="button" class="btn btn-secondary btn-sm" style="width:100%;margin-bottom:8px;color:#0f766e;border-color:#99f6e4;background:#f0fdfa;font-weight:700;font-size:11px;" onclick="openOrderJobsheetPDF(\'' + ord.orderId + '\')">📄 Buka Jobsheet PDF</button>' : '') +

        // Cream Nameset Box (disembunyikan khusus Order Online jika tidak diisi nameset)
        (showNamesetBox ?
          '<div class="nameset-highlight-box">' +
            '<div class="nameset-label">NAMESET:</div>' +
            '<div class="nameset-val">' + namesetTxt + '</div>' +
          '</div>' : ''
        ) +
        (function() {
          var catBaju = (itemDet.catatanItem && itemDet.catatanItem !== '-') ? itemDet.catatanItem : ((ord.catatan && ord.catatan !== '-') ? ord.catatan : '');
          if (!catBaju) return '';
          return '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:6px;padding:6px 8px;margin-bottom:8px;font-size:11px;color:#1e3a8a;">' +
            '<strong style="font-size:10px;text-transform:uppercase;color:#1d4ed8;">Catatan Baju:</strong><br>' + catBaju +
          '</div>';
        })() +

        // 3-Stage (or 4-Stage with DESAIN for Online orders, or 3-Marker CUTTING/SUBLIM/QC + Komponen PRINT/QC for Makloon)
        (function() {
          var perms = getStagePermissions();
          if (isMakloonOrd) {
            var cutActive = !!ord.cuttingDone;
            var canCut = perms.canCutting || perms.canSublim || perms.canQc;
            var lockAttrMkl = ' disabled style="cursor:not-allowed;opacity:0.65;" title="Hanya bisa diubah oleh petugas bagian terkait"';
            var defaultComps = ['Badan Depan', 'Belakang', 'Tangan', 'Kerah', 'Aplikasi'];
            var kompText = String(itemDet.catatanItem || ord.catatan || '');
            var kompMatch = kompText.match(/\[Komponen:\s*([^\]]+)\]/i);
            var activeComps = kompMatch
              ? kompMatch[1].split(',').map(function(s) { return s.trim(); }).filter(Boolean)
              : defaultComps;
            if (!activeComps.length) activeComps = defaultComps;
            var partsState = ord.makloonParts || { print: {}, qc: {} };
            var shortCompLabel = function(c) {
              if (c === 'Badan Depan') return 'Depan';
              return c;
            };
            var renderPartRow = function(stageKey, rowTitle, activeBg, activeBorder, canEdit) {
              var stMap = partsState[stageKey] || {};
              return '<div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:4px;">' +
                '<span style="font-size:9px;font-weight:800;color:#475569;min-width:34px;">' + rowTitle + ':</span>' +
                activeComps.map(function(cp) {
                  var isOn = !!stMap[cp];
                  var safeCp = cp.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                  return '<button type="button" ' +
                    (canEdit ? 'onclick="handleToggleMakloonPart(this, \'' + ord.orderId + '\', \'' + stageKey + '\', \'' + safeCp + '\')" ' : 'disabled ') +
                    'style="padding:2px 6px;border-radius:999px;font-size:9px;font-weight:700;cursor:' + (canEdit ? 'pointer' : 'not-allowed') + ';border:1px solid ' + (isOn ? activeBorder : '#cbd5e1') + ';background:' + (isOn ? activeBg : '#f8fafc') + ';color:' + (isOn ? '#ffffff' : '#475569') + ';transition:all 0.12s;">' +
                    (isOn ? '✓ ' : '') + shortCompLabel(cp) +
                  '</button>';
                }).join('') +
              '</div>';
            };
            return '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:6px 8px;margin-bottom:8px;">' +
              renderPartRow('print', 'PRINT', '#ea580c', '#c2410c', perms.canSublim) +
              renderPartRow('qc', 'QC', '#dc2626', '#b91c1c', perms.canQc) +
            '</div>' +
            '<div class="status-btn-strip" style="grid-template-columns:repeat(3,1fr);">' +
              '<button class="status-toggle-btn ' + (cutActive ? 'active-cutting' : '') + '" id="btnFloorCut_' + (ord.nomorOrder || ord.orderId) + '" ' +
                (canCut ? 'onclick="handleFloorToggleCutting(this, \'' + ord.orderId + '\', \'' + ord.nomorOrder + '\')"' : lockAttrMkl) + '>' +
                (cutActive ? 'CUTTING OK' : 'CUTTING') +
              '</button>' +
              '<button class="status-toggle-btn ' + (subActive ? 'active-sublim' : '') + '" id="btnFloorSub_' + (ord.nomorOrder || ord.orderId) + '" ' +
                (perms.canSublim ? 'onclick="handleFloorToggleSublim(this, \'' + ord.orderId + '\', \'' + ord.nomorOrder + '\')"' : lockAttrMkl) + '>' +
                (subActive ? 'SUBLIM OK' : 'SUBLIM') +
              '</button>' +
              '<button class="status-toggle-btn ' + (qcActive ? 'active-qc' : '') + '" id="btnFloorQc_' + (ord.nomorOrder || ord.orderId) + '" ' +
                (perms.canQc ? 'onclick="handleFloorToggleQC(this, \'' + ord.orderId + '\', ' + ord.totalPcs + ', \'' + ord.nomorOrder + '\')"' : lockAttrMkl) + '>' +
                (qcActive ? 'QC OK' : 'QC') +
              '</button>' +
            '</div>';
          }
          var canSeeDesain = (ord.tipeOrder !== 'Offline') && perms.canSublim;
          var desainActive = !!ord.desainSent;
          var isLockedBySJ = isOrderLockedBySJ_(ord);
          var lockAttr = ' disabled style="cursor:not-allowed;opacity:0.65;" title="Hanya bisa diubah oleh petugas bagian terkait"';
          var sjLockAttr = ' disabled style="cursor:not-allowed;opacity:0.85;" title="Terkunci: Sudah masuk Surat Jalan Konveksi"';
          return '<div class="status-btn-strip"' + (canSeeDesain ? ' style="grid-template-columns:repeat(4,1fr);"' : '') + '>' +
            (canSeeDesain ?
              '<button class="status-toggle-btn ' + (desainActive ? 'active-desain' : '') + '" id="btnFloorDesain_' + (ord.nomorOrder || ord.orderId) + '" ' +
                (isLockedBySJ ? sjLockAttr : 'onclick="handleFloorToggleDesain(this, \'' + ord.orderId + '\', \'' + ord.nomorOrder + '\')"') + '>' +
                (desainActive ? 'DESAIN OK' : 'DESAIN') +
              '</button>'
              : '') +
            '<button class="status-toggle-btn ' + (subActive ? 'active-sublim' : '') + '" id="btnFloorSub_' + (ord.nomorOrder || ord.orderId) + '" ' +
              (isLockedBySJ ? sjLockAttr : (perms.canSublim ? 'onclick="handleFloorToggleSublim(this, \'' + ord.orderId + '\', \'' + ord.nomorOrder + '\')"' : lockAttr)) + '>' +
              (subActive ? 'SUBLIM OK' : 'SUBLIM') +
            '</button>' +
            '<button class="status-toggle-btn ' + (qcActive ? 'active-qc' : '') + '" id="btnFloorQc_' + (ord.nomorOrder || ord.orderId) + '" ' +
              (isLockedBySJ ? sjLockAttr : (perms.canQc ? 'onclick="handleFloorToggleQC(this, \'' + ord.orderId + '\', ' + ord.totalPcs + ', \'' + ord.nomorOrder + '\')"' : lockAttr)) + '>' +
              (qcActive ? 'QC OK' : 'QC') +
            '</button>' +
            '<button class="status-toggle-btn ' + (kirimActive ? 'active-kirim' : '') + '" id="btnFloorKirim_' + (ord.nomorOrder || ord.orderId) + '" ' +
              (perms.canPacking ? 'onclick="handleFloorToggleKirim(this, \'' + ord.orderId + '\', ' + ord.totalPcs + ', \'' + ord.nomorOrder + '\')"' : lockAttr) + '>' +
              (kirimActive ? 'TERKIRIM' : 'KIRIM') +
            '</button>' +
          '</div>';
        })() +
        '<div class="status-btn-subtext">' +
          '<span>Tgl: ' + (ord.tanggal || '-') + '</span>' +
          '<span>' + (isOrderLockedBySJ_(ord) ? '🔒 ' : '') + (kirimActive ? 'Selesai' : (qcActive ? 'Siap Kirim' : 'Proses')) + '</span>' +
        '</div>' +
      '</div>';
  }

  html += '</div>';
  container.innerHTML = html;
  if (typeof syncFloorBulkBarState === 'function') syncFloorBulkBarState();
}

function runSequentialTasks_(items, workerFn) {
  var list = Array.isArray(items) ? items : [];
  var idx = 0;
  var okCount = 0;
  var errList = [];
  function step() {
    if (idx >= list.length) {
      return Promise.resolve({ okCount: okCount, total: list.length, errors: errList });
    }
    var curIdx = idx;
    var curItem = list[curIdx];
    idx++;
    return Promise.resolve()
      .then(function() { return workerFn(curItem, curIdx, list.length); })
      .then(function(res) {
        okCount++;
        return { item: curItem, res: res };
      })
      .catch(function(err) {
        errList.push({ item: curItem, error: (err && err.message) ? err.message : String(err || 'Error') });
      })
      .then(step);
  }
  return step();
}

function toggleAllFloorCards(checked) {
  var chks = document.querySelectorAll('.ws-floor-chk');
  for (var i = 0; i < chks.length; i++) {
    chks[i].checked = !!checked;
  }
  syncFloorBulkBarState();
}

function syncFloorBulkBarState() {
  var chks = document.querySelectorAll('.ws-floor-chk');
  var selCount = 0;
  for (var i = 0; i < chks.length; i++) {
    if (chks[i].checked) selCount++;
  }
  var allChk = document.getElementById('wsFloorChkAll');
  if (allChk) {
    allChk.disabled = chks.length === 0;
    allChk.checked = (chks.length > 0 && selCount === chks.length);
    allChk.indeterminate = (selCount > 0 && selCount < chks.length);
  }
  var cntEl = document.getElementById('wsFloorSelCount');
  if (cntEl) cntEl.innerText = selCount + ' dipilih';
  var btns = document.querySelectorAll('.ws-floor-bulk-btn');
  for (var b = 0; b < btns.length; b++) {
    btns[b].disabled = (selCount === 0);
  }
}

function handleBulkFloorAction(btnEl, stageKey) {
  var perms = getStagePermissions();
  if ((stageKey === 'desain' || stageKey === 'sublim') && !perms.canSublim) {
    showToast('Akses ditolak: Khusus Operator Sublim / Admin / Owner.', 'error');
    return;
  }
  if (stageKey === 'qc' && !perms.canQc) {
    showToast('Akses ditolak: Khusus Petugas QC / Admin / Owner.', 'error');
    return;
  }
  if (stageKey === 'kirim' && !perms.canPacking) {
    showToast('Akses ditolak: Khusus Bagian Packing / Admin / Owner.', 'error');
    return;
  }

  var chks = document.querySelectorAll('.ws-floor-chk:checked');
  var ordMap = {};
  (window.rawFloorOrders || []).forEach(function(o) { ordMap[o.orderId] = o; });

  var targets = [];
  for (var i = 0; i < chks.length; i++) {
    var oid = chks[i].getAttribute('data-ord-id');
    var ord = ordMap[oid];
    if (!ord) continue;
    var lockedBySJ = isOrderLockedBySJ_(ord);
    if (stageKey === 'desain') {
      if (ord.tipeOrder === 'Online' && !lockedBySJ && !ord.desainSent) targets.push(ord);
    } else if (stageKey === 'sublim') {
      if (!lockedBySJ && !(ord.sublim && ord.sublim.status === 'Selesai')) targets.push(ord);
    } else if (stageKey === 'qc') {
      if (!lockedBySJ && !(ord.qc && ord.qc.siapJahit > 0)) targets.push(ord);
    } else if (stageKey === 'kirim') {
      if (!(ord.statusOrder === 'Dikirim' || ord.statusOrder === 'Selesai')) targets.push(ord);
    }
  }

  if (targets.length === 0) {
    showToast('Tidak ada pesanan tercentang yang perlu diproses pada tahap ini (atau terkunci Surat Jalan).', 'info');
    return;
  }

  var labelMap = { desain: 'DESAIN OK', sublim: 'SUBLIM OK', qc: 'QC OK', kirim: 'TERKIRIM (PACKING)' };
  if (!confirm('Tandai ' + targets.length + ' pesanan sekaligus sebagai ' + (labelMap[stageKey] || stageKey) + '?')) return;

  var origLabel = btnEl ? btnEl.innerHTML : '';
  var allBtns = document.querySelectorAll('.ws-floor-bulk-btn');
  for (var k = 0; k < allBtns.length; k++) allBtns[k].disabled = true;

  runSequentialTasks_(targets, function(ord, idx, total) {
    if (btnEl) btnEl.innerText = '⏳ ' + (idx + 1) + '/' + total + '...';
    if (stageKey === 'desain') {
      return callBackend('apiToggleDesainSent', { orderId: ord.orderId, desainSent: true }).then(function() {
        ord.desainSent = true;
      });
    }
    if (stageKey === 'sublim') {
      return callBackend('apiToggleSublim', { orderId: ord.orderId, nomorOrder: ord.nomorOrder, newStatus: 'Selesai' }).then(function() {
        if (!ord.sublim) ord.sublim = {};
        ord.sublim.status = 'Selesai';
      });
    }
    if (stageKey === 'qc') {
      var pcs = parseInt(ord.totalPcs, 10) || 1;
      return callBackend('apiSaveQC', { orderId: ord.orderId, nomorOrder: ord.nomorOrder, jumlahDiperiksa: pcs, jumlahReject: 0, catatan: 'Bulk Action QC Floor' }).then(function() {
        if (!ord.qc) ord.qc = {};
        ord.qc.status = 'Lolos QC';
        ord.qc.siapJahit = pcs;
      });
    }
    var totOrdPcs = parseInt(ord.totalPcs, 10) || 1;
    var targetItemId = (ord.itemDetail && ord.itemDetail.itemId) || (ord.allItems && ord.allItems[0] && ord.allItems[0].itemId) || '';
    return callBackend('apiToggleItemProgress', {
      orderId: ord.orderId,
      nomorOrder: ord.nomorOrder,
      itemId: targetItemId,
      itemIndex: 0,
      stage: 'packing',
      unitIndex: 0,
      active: true
    }).then(function(res) {
      ord.statusOrder = 'Dikirim';
      if (ord.itemDetail) {
        if (!ord.itemDetail.stageProgress) ord.itemDetail.stageProgress = { sublim: false, qc: false, packing: false };
        ord.itemDetail.stageProgress.packing = true;
      }
      if (res && res.summary) {
        ord.itemProgressSummary = { hasProgress: true, sublimCount: res.summary.sublimPcs, qcCount: res.summary.qcPcs, packingCount: res.summary.packingPcs };
      } else {
        ord.itemProgressSummary = Object.assign({}, ord.itemProgressSummary || {}, { hasProgress: true, packingCount: totOrdPcs });
      }
    });
  }).then(function(summary) {
    if (btnEl) btnEl.innerHTML = origLabel;
    if (typeof recalculateFloorKPIDynamically === 'function') recalculateFloorKPIDynamically();
    if (typeof applyFloorFilters === 'function') applyFloorFilters();
    if (summary.errors.length > 0) {
      showToast('Berhasil ' + summary.okCount + ' order, gagal ' + summary.errors.length + ' order.', 'warning');
    } else {
      showToast('✅ ' + summary.okCount + ' pesanan berhasil ditandai ' + (labelMap[stageKey] || stageKey) + '!', 'success');
    }
  });
}

// ============================================================================
// FLOOR KANBAN FILTER ENGINE (STAGE, DATE, CHANNEL, TYPE, & REAL-TIME SEARCH)
// ============================================================================

function setFloorStageFilter(stage) {
  if (!window.floorFilter) window.floorFilter = {};
  if (window.floorFilter.stage === stage && stage !== 'all') {
    window.floorFilter.stage = 'all';
  } else {
    window.floorFilter.stage = stage;
    if (stage === 'deadline') {
      window.floorFilter.date = 'all';
      window.floorFilter.type = 'all';
      var fDateEl = document.getElementById('floorDateSelect');
      var fTypeEl = document.getElementById('floorTypeSelect');
      if (fDateEl) fDateEl.value = 'all';
      if (fTypeEl) fTypeEl.value = 'all';
    }
  }
  window.floorFilter.page = 1;
  if (window.rawFloorKPI) renderFloorKPI(window.rawFloorKPI);
  applyFloorFilters();
}

function setFloorDateFilter(dateMode) {
  if (!window.floorFilter) window.floorFilter = {};
  window.floorFilter.date = dateMode;
  window.floorFilter.page = 1;
  var sel = document.getElementById('floorDateSelect');
  if (sel && sel.value !== dateMode) sel.value = dateMode;
  var custInput = document.getElementById('floorDateCustom');
  if (custInput) {
    if (dateMode === 'custom') {
      custInput.style.display = 'inline-block';
      if (!custInput.value) {
        custInput.value = getYMDOffset(0);
      }
      window.floorFilter.customDate = custInput.value;
    } else {
      custInput.style.display = 'none';
      custInput.value = '';
      window.floorFilter.customDate = '';
    }
  }
  applyFloorFilters();
}

function handleFloorCustomDate(val) {
  if (!window.floorFilter) window.floorFilter = {};
  var sel = document.getElementById('floorDateSelect');
  if (val) {
    window.floorFilter.date = 'custom';
    window.floorFilter.customDate = val;
    if (sel) sel.value = 'custom';
  } else {
    window.floorFilter.date = 'today';
    window.floorFilter.customDate = '';
    if (sel) sel.value = 'today';
  }
  window.floorFilter.page = 1;
  applyFloorFilters();
}

function setFloorCustomerFilter(cust) {
  if (!window.floorFilter) window.floorFilter = {};
  window.floorFilter.customer = cust || 'all';
  window.floorFilter.page = 1;
  var sel = document.getElementById('floorCustomerFilter');
  if (sel && sel.value !== window.floorFilter.customer) {
    sel.value = window.floorFilter.customer;
  }
  applyFloorFilters();
}

function setFloorTypeFilter(type) {
  if (!window.floorFilter) window.floorFilter = {};
  window.floorFilter.type = type || 'Online';
  window.floorFilter.page = 1;
  var sel = document.getElementById('floorTypeSelect');
  if (sel && sel.value !== window.floorFilter.type) {
    sel.value = window.floorFilter.type;
  }
  applyFloorFilters();
}

function handleFloorSearch() {
  if (!window.floorFilter) window.floorFilter = {};
  var input = document.getElementById('floorSearchInput');
  window.floorFilter.search = (input ? input.value : '').toLowerCase().trim();
  window.floorFilter.page = 1;
  applyFloorFilters();
}

function resetAllFloorFilters() {
  window.floorFilter = {
    stage: 'all',
    date: 'today',
    customDate: '',
    customer: 'all',
    type: 'Online',
    search: '',
    page: 1,
    pageSize: (window.floorFilter && window.floorFilter.pageSize) ? normalizeArteesPageSize(window.floorFilter.pageSize) : 25
  };

  if (window.pendingFloorFilter) {
    var pf = window.pendingFloorFilter;
    window.pendingFloorFilter = null;
    if (pf.stage) window.floorFilter.stage = pf.stage;
    if (pf.date) window.floorFilter.date = pf.date;
    if (pf.type) window.floorFilter.type = pf.type;
    var fDateEl = document.getElementById('floorDateSelect');
    var fTypeEl = document.getElementById('floorTypeSelect');
    if (fDateEl) fDateEl.value = window.floorFilter.date;
    if (fTypeEl) fTypeEl.value = window.floorFilter.type;
  }
  var sInput = document.getElementById('floorSearchInput');
  if (sInput) sInput.value = '';
  var cDate = document.getElementById('floorDateCustom');
  if (cDate) {
    cDate.value = '';
    cDate.style.display = 'none';
  }
  var selDate = document.getElementById('floorDateSelect');
  if (selDate) selDate.value = 'today';
  var selType = document.getElementById('floorTypeSelect');
  if (selType) selType.value = 'Online';
  var selCust = document.getElementById('floorCustomerFilter');
  if (selCust) selCust.value = 'all';

  applyFloorFilters();
}

function parseDateYMD(val) {
  if (!val) return '';
  if (val instanceof Date) {
    var y = val.getFullYear();
    var m = String(val.getMonth() + 1); if (m.length < 2) m = '0' + m;
    var d = String(val.getDate()); if (d.length < 2) d = '0' + d;
    return y + '-' + m + '-' + d;
  }
  var s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
  var parts = s.split(/[\/\-\.]/);
  if (parts.length === 3 && parts[2].length === 4) {
    var d = parts[0].length < 2 ? '0' + parts[0] : parts[0];
    var m = parts[1].length < 2 ? '0' + parts[1] : parts[1];
    return parts[2] + '-' + m + '-' + d;
  }
  return s.substring(0, 10);
}

function getYMDOffset(daysOffset) {
  var d = new Date();
  if (daysOffset) d.setDate(d.getDate() + daysOffset);
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1); if (m.length < 2) m = '0' + m;
  var day = String(d.getDate()); if (day.length < 2) day = '0' + day;
  return y + '-' + m + '-' + day;
}

function updateFloorCustomerDropdown(dateMatchedOrders) {
  var sel = document.getElementById('floorCustomerFilter');
  if (!sel) return;
  var counts = {};
  var names = [];
  for (var i = 0; i < dateMatchedOrders.length; i++) {
    var cName = (dateMatchedOrders[i].namaPelanggan || '').trim();
    if (!cName) continue;
    if (!counts[cName]) {
      counts[cName] = 0;
      names.push(cName);
    }
    counts[cName]++;
  }
  names.sort();

  var curVal = (window.floorFilter && window.floorFilter.customer) ? window.floorFilter.customer : 'all';
  if (curVal !== 'all' && !counts[curVal]) {
    curVal = 'all';
    if (window.floorFilter) window.floorFilter.customer = 'all';
  }

  var opts = '<option value="all">Semua Customer (' + names.length + ')</option>';
  for (var j = 0; j < names.length; j++) {
    var nm = names[j];
    opts += '<option value="' + nm.replace(/"/g, '&quot;') + '"' + (curVal === nm ? ' selected' : '') + '>' + nm + ' (' + counts[nm] + ')</option>';
  }
  sel.innerHTML = opts;
  sel.value = curVal;
}

function formatIndoDateUpper(ymd) {
  if (!ymd || ymd.length < 10) return '';
  var bulan = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
  var parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  var d = parseInt(parts[2], 10);
  var mIdx = parseInt(parts[1], 10) - 1;
  var y = parts[0];
  return d + ' ' + (bulan[mIdx] || parts[1]) + ' ' + y;
}

function updateOnlineDateBanner(f, todayStr, yestStr) {
  var el = document.getElementById('wsOnlineDateTitle');
  if (!el) return;
  var label = '';
  if (!f || f.date === 'today') {
    label = formatIndoDateUpper(todayStr);
  } else if (f.date === 'yesterday') {
    label = formatIndoDateUpper(yestStr);
  } else if (f.date === 'custom' && f.customDate) {
    label = formatIndoDateUpper(f.customDate);
  } else if (f.date === '7days') {
    label = '7 HARI TERAKHIR';
  } else {
    label = 'SEMUA TANGGAL';
  }
  var typeLabel = (f && f.type === 'Offline') ? 'ORDER OFFLINE ' : ((f && f.type === 'Makloon') ? 'ORDER MAKLOON ' : ((f && f.type === 'all') ? 'SEMUA TIPE ORDER ' : 'ORDER ONLINE '));
  el.textContent = typeLabel + label;
}

function applyFloorFilters() {
  if (!window.rawFloorOrders) return;
  var f = window.floorFilter || { stage: 'all', date: 'today', customer: 'all', type: 'Online', search: '' };
  var all = window.rawFloorOrders;

  var todayStr = getYMDOffset(0);
  var yestStr = getYMDOffset(-1);
  var sevenDaysStr = getYMDOffset(-7);

  updateOnlineDateBanner(f, todayStr, yestStr);

  // Kumpulkan order yang cocok dengan filter TANGGAL & TIPE (Online / Offline)
  var dateMatchedOrders = all.filter(function(o) {
    if (o.statusOrder === 'Dibatalkan') return false;
    var oTipe = o.tipeOrder || 'Online';
    if (f.type && f.type !== 'all' && oTipe !== f.type) return false;
    if (f.date !== 'all') {
      var ordDate = parseDateYMD(o.tanggal || o.deadline || '');
      if (f.date === 'today' && ordDate !== todayStr) return false;
      if (f.date === 'yesterday' && ordDate !== yestStr) return false;
      if (f.date === '7days' && (ordDate < sevenDaysStr || ordDate > todayStr)) return false;
      if (f.date === 'custom' && f.customDate && ordDate !== f.customDate) return false;
    }
    return true;
  });
  updateFloorCustomerDropdown(dateMatchedOrders);
  recalculateFloorKPIDynamically(dateMatchedOrders);

  var filtered = dateMatchedOrders.filter(function(o) {
    var pcs = parseInt(o.totalPcs, 10) || 1;
    var isShipped = (o.statusOrder === 'Dikirim' || o.statusOrder === 'Selesai');
    var isSublimOk = (o.sublim && o.sublim.status === 'Selesai');
    var qcPcs = (o.qc && parseInt(o.qc.siapJahit, 10)) || 0;
    var isQcOk = (qcPcs >= pcs) || (o.konveksi && o.konveksi.totalKembali >= pcs);

    if (o.itemProgressSummary && o.itemProgressSummary.hasProgress) {
      if (o.itemProgressSummary.packingCount >= pcs && pcs > 0) isShipped = true;
      else if (o.itemProgressSummary.qcCount >= pcs && pcs > 0) isQcOk = true;
      else if (o.itemProgressSummary.sublimCount >= pcs && pcs > 0) isSublimOk = true;
    }

    // 1. STAGE FILTER
    if (f.stage === 'sublim') {
      if (isSublimOk || isShipped) return false;
    } else if (f.stage === 'qc') {
      if (!isSublimOk || isQcOk || isShipped) return false;
    } else if (f.stage === 'kirim') {
      if (!isQcOk || isShipped) return false;
    } else if (f.stage === 'selesai') {
      if (!isShipped) return false;
    } else if (f.stage === 'deadline') {
      var dlStr = parseDateYMD(o.deadline || '');
      if (isShipped || !dlStr || dlStr > todayStr) return false;
    }

    // 2. CUSTOMER FILTER (Sesuai tanggal aktif)
    if (f.customer && f.customer !== 'all') {
      if ((o.namaPelanggan || '').trim() !== f.customer) return false;
    }

    // 4. TYPE FILTER (Sudah difilter di dateMatchedOrders berdasarkan Order Online / Offline)

    // 5. SEARCH FILTER
    if (f.search) {
      var term = f.search;
      var mNo = (o.nomorOrder || '').toLowerCase().indexOf(term) !== -1;
      var mCust = (o.namaPelanggan || '').toLowerCase().indexOf(term) !== -1;
      var mMp = (o.nomorMarketplace || '').toLowerCase().indexOf(term) !== -1;
      var mItem = (o.itemDetail && o.itemDetail.namaModel || '').toLowerCase().indexOf(term) !== -1;
      var mNameset = false;
      if (o.firstNameset && o.firstNameset.namaPemain) {
        mNameset = o.firstNameset.namaPemain.toLowerCase().indexOf(term) !== -1;
      }
      if (!mNo && !mCust && !mMp && !mItem && !mNameset) return false;
    }

    return true;
  });

  var floorSlice = getClientPageSlice(filtered, f);
  window.floorFilter = f;

  // Update Counter Display
  var counterEl = document.getElementById('floorCounterText');
  if (counterEl) {
    counterEl.innerText = 'Menampilkan ' + floorSlice.pageItems.length + ' dari ' + filtered.length + ' Pesanan (Total: ' + all.length + ')';
  }

  renderFloorCardsGrid(floorSlice.pageItems);

  var floorPagEl = document.getElementById('floorPaginationBar');
  if (floorPagEl) {
    floorPagEl.innerHTML = buildArteesPaginationHtml({
      key: 'floorOnline',
      page: floorSlice.page,
      pageSize: floorSlice.pageSize,
      totalItems: floorSlice.totalItems,
      totalPages: floorSlice.totalPages,
      floating: true,
      onChange: function(p, sz) {
        if (!window.floorFilter) window.floorFilter = {};
        window.floorFilter.page = p;
        window.floorFilter.pageSize = sz;
        applyFloorFilters();
      }
    });
  }
}

// ============================================================================
// TAB 2: LEMBAR KERJA PRODUKSI OFFLINE & CUSTOM ROMBONGAN (GAMBAR REFERENSI #2)
// ============================================================================

function loadProductionWorksheetOfflineView(container, poId) {
  container.innerHTML = 
    // HEADER & TAB SWITCHER
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">' +
      '<div>' +
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:4px;">' +
          '<span class="badge-trend" style="background:#0f172a;color:#fff;padding:4px 10px;border-radius:6px;font-weight:800;">ARTEES SYSTEM</span>' +
          '<h2 style="font-size:18px;font-weight:800;color:var(--text-main);margin:0;">LEMBAR KERJA PRODUKSI — PESANAN OFFLINE & CUSTOM ROMBONGAN</h2>' +
          '<span class="badge-trend" style="background:#dbeafe;color:#1e40af;font-weight:700;">STASIUN PRODUKSI 04</span>' +
        '</div>' +
        '<p style="font-size:12px;color:var(--text-muted);margin:0;">Alur Kerja SPK Teknis Jahit, Galeri ACC Desain & Eksekusi Nameset Per Pemain</p>' +
      '</div>' +
      '<div style="display:flex;align-items:center;gap:8px;">' +
        '<button class="btn ' + (window.productionActiveTab === 'online' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="switchWorksheetTab(\'online\')">' +
          '<svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z"/></svg> Tab 1: Pesanan Online' +
        '</button>' +
        '<button class="btn ' + (window.productionActiveTab === 'offline' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="switchWorksheetTab(\'offline\')">' +
          '<svg width="14" height="14" fill="currentColor" viewBox="0 0 24 24"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg> Tab 2: Pesanan Offline Custom (Aktif)' +
        '</button>' +
      '</div>' +
    '</div>' +

    // SUB-HEADER: INFINITE SOP RUNNING TEXT
    renderWsSopTickerHtml() +

    '<div id="offlineWorksheetBody">' +
      '<p style="padding:36px;text-align:center;color:var(--text-muted);"><span class="spinner"></span> Memuat spesifikasi SPK & galeri ACC desain...</p>' +
    '</div>';

  callBackend('apiGetProductionWorksheetOffline', poId).then(function(res) {
    window._offlineWorksheetData = res;
    if (res && res.syncSeq && typeof recordInitialRealtimeSeq === 'function') {
      recordInitialRealtimeSeq('artees:ws:offline', res.syncSeq);
    }
    var body = document.getElementById('offlineWorksheetBody');
    if (!body) return;
    if (!res || !res.selectedPO) {
      body.innerHTML =
        '<div class="content-card" style="padding:40px;text-align:center;">' +
          '<h3 style="margin:0 0 8px 0;">Antrean Multi-PO Offline Kosong</h3>' +
          '<p style="color:var(--text-muted);margin:0;">Belum ada Pesanan Offline yang sedang berjalan di produksi.<br><small>PO yang sudah selesai 100% otomatis dipindahkan ke Laporan & Dashboard Admin/Owner.</small></p>' +
        '</div>';
      return;
    }
    renderOfflineWorksheetContent(res);
  });
}

function renderOfflineWorksheetContent(res) {
  window._offlineWorksheetData = res;
  var body = document.getElementById('offlineWorksheetBody');
  if (!body) return;

  var sel = res.selectedPO;
  var poCards = res.poCards || [];
  var metrics = sel.metrics || {};
  var photos = sel.accPhotos || {};
  var players = sel.players || [];
  var perms = getStagePermissions();

  var defaultTampakDepan = photos.tampakDepan || '';
  var defaultTampakBelakang = photos.tampakBelakang || '';
  var defaultKerah = photos.detailKerah || '';
  var defaultLengan = photos.detailLengan || '';

  var html = 
    // 1. ZONA ATAS: CAROUSEL ANTREAN MULTI-PO BERJALAN
    '<div style="margin-bottom:18px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
        '<h4 style="font-size:13px;font-weight:800;color:var(--text-main);margin:0;">Antrean Multi-PO Produksi Berjalan (' + poCards.length + ' PO Aktif)</h4>' +
        '<small style="color:var(--text-muted);">Klik kartu untuk membuka SPK tim</small>' +
      '</div>' +
      '<div class="po-carousel">';

  for (var c = 0; c < poCards.length; c++) {
    var p = poCards[c];
    var isAktif = p.isSelected;
    html += 
      '<div class="po-carousel-card ' + (isAktif ? 'active-po' : '') + '" onclick="switchWorksheetTab(\'offline\', \'' + p.orderId + '\')">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">' +
          '<span class="po-card-status ' + (isAktif ? 'status-pill-sublim' : 'floor-card-badge') + '" style="' + (isAktif ? 'background:#0f172a;color:#fff;' : '') + '">' +
            p.statusBadge +
          '</span>' +
          '<strong style="font-size:14px;">' + p.totalPcs + ' <small style="font-size:10px;font-weight:600;">Pcs</small></strong>' +
        '</div>' +
        '<div style="font-size:13px;font-weight:800;color:var(--text-main);">' + p.nomorOrder + '</div>' +
        '<div style="font-size:12px;font-weight:700;color:var(--primary);margin-bottom:6px;">' + p.namaPelanggan + '</div>' +
        '<div style="font-size:10px;color:var(--text-muted);">' +
          '<div>● Sublimasi: <strong>' + (p.sublimPct !== undefined ? p.sublimPct : 0) + '%</strong></div>' +
          '<div>● Target: ' + p.deadline + '</div>' +
        '</div>' +
      '</div>';
  }

  html += '</div></div>' +

    // 2. ZONA TENGAH: SPLIT 2-KOLOM (SPK TEKNIS & GALERI ACC DESAIN)
    '<div class="spk-split-grid">' +
      // KOLOM KIRI: LEMBAR SPK SPESIFIKASI JAHIT
      '<div class="content-card" style="margin:0;padding:18px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px;">' +
          '<div>' +
            '<span class="badge-trend" style="background:#0f172a;color:#fff;font-size:10px;padding:2px 8px;border-radius:4px;">Aktif Terpilih</span> ' +
            '<span style="font-size:11px;color:var(--text-muted);">' + sel.nomorPO + '</span>' +
            '<h3 style="font-size:16px;font-weight:800;color:var(--text-main);margin:4px 0 0 0;">' + sel.namaTim + '</h3>' +
          '</div>' +
          (perms.canSeeFinance ?
            '<div style="background:#faf5ff;border:1px solid #e9d5ff;padding:6px 12px;border-radius:8px;text-align:right;">' +
              '<div style="font-size:10px;font-weight:700;color:#7c3aed;">STATUS PEMBAYARAN</div>' +
              '<div style="font-size:12px;font-weight:800;color:#0f172a;">' + (sel.statusBayar || '-') + ' • Sisa Rp ' + (sel.sisaTagihan || 0).toLocaleString('id-ID') + '</div>' +
            '</div>' : ''
          ) +
        '</div>' +

        // 6 SPESIFIKASI JAHIT BAKU
        '<div class="spk-specs-grid">' +
          '<div class="spec-item"><span>FORMAT PAKET</span><strong>' + sel.formatPaket + '</strong></div>' +
          '<div class="spec-item"><span>BAHAN UTAMA (KAIN)</span><strong>' + sel.bahanKain + '</strong></div>' +
          '<div class="spec-item"><span>KONSTRUKSI KERAH</span><strong>' + sel.konstruksiKerah + '</strong></div>' +
          '<div class="spec-item"><span>BAHAN RIB LEHER/UJUNG</span><strong>' + sel.bahanRib + '</strong></div>' +
          '<div class="spec-item"><span>KONFIGURASI LENGAN</span><strong>' + sel.konfigurasiLengan + '</strong></div>' +
          '<div class="spec-item"><span>PROFIL TINTA & WARNA</span><strong>' + sel.profilTinta + '</strong></div>' +
        '</div>' +

        // CATATAN KHUSUS PENJAHIT & OPERATOR PRESS
        '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;font-size:11px;color:#1e40af;margin-bottom:12px;">' +
          '<strong>ℹ Catatan Khusus Penjahit & Operator Press:</strong> ' + sel.catatanKhusus +
        '</div>' +

        '<div style="display:flex;justify-content:space-between;font-size:10px;color:var(--text-muted);">' +
          '<span>Supervisor Line: <strong>' + sel.supervisor + '</strong></span>' +
          '<span>SPK Dicetak: <strong>' + sel.spkDicetak + '</strong></span>' +
        '</div>' +
      '</div>' +

      // KOLOM KANAN: GALERI ACC DESAIN DISETUJUI PEMESAN (4 FOTO RESOLUSI TINGGI)
      '<div class="content-card" style="margin:0;padding:18px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
          '<h4 style="font-size:13px;font-weight:800;color:var(--text-main);margin:0;display:flex;align-items:center;gap:6px;">' +
            '🖼 Galeri ACC Desain Disetujui Pemesan' +
          '</h4>' +
          '<span class="badge-trend" style="background:#dcfce7;color:#15803d;font-weight:700;">Versi 3 (Final Signed)</span>' +
        '</div>' +

        '<div class="acc-gallery-grid">' +
          '<div class="acc-photo-card">' +
            '<div class="acc-photo-wrap">' +
              (defaultTampakDepan ? buildArteesImgTag(defaultTampakDepan, 'Tampak Depan', 'w600', 'onclick="openLightbox(\'' + defaultTampakDepan + '\', \'Tampak Depan\')"') : '<div>Belum ada foto</div>') +
            '</div>' +
            '<div class="acc-photo-title">TAMPAK DEPAN</div>' +
          '</div>' +
          '<div class="acc-photo-card">' +
            '<div class="acc-photo-wrap">' +
              (defaultTampakBelakang ? buildArteesImgTag(defaultTampakBelakang, 'Tampak Belakang', 'w600', 'onclick="openLightbox(\'' + defaultTampakBelakang + '\', \'Tampak Belakang\')"') : '<div>Belum ada foto</div>') +
            '</div>' +
            '<div class="acc-photo-title">TAMPAK BELAKANG</div>' +
          '</div>' +
          '<div class="acc-photo-side-stack">' +
            '<div class="acc-photo-card">' +
              '<div class="acc-photo-wrap">' +
                (defaultKerah ? buildArteesImgTag(defaultKerah, 'Detail Kerah', 'w600', 'onclick="openLightbox(\'' + defaultKerah + '\', \'Detail Kerah\')"') : '<div>Belum ada foto</div>') +
              '</div>' +
              '<div class="acc-photo-title">DETAIL KERAH</div>' +
            '</div>' +
            '<div class="acc-photo-card">' +
              '<div class="acc-photo-wrap">' +
                (defaultLengan ? buildArteesImgTag(defaultLengan, 'Detail Celana/Bawah', 'w600', 'onclick="openLightbox(\'' + defaultLengan + '\', \'Detail Celana/Bawah\')"') : '<div>Belum ada foto</div>') +
              '</div>' +
              '<div class="acc-photo-title">DETAIL BAWAH / CELANA</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    // 3. ZONA BAWAH: TABEL EKSEKUSI NAMESET OPERATOR PER PEMAIN
    '<div class="content-card" style="margin-top:20px;padding:18px;">' +
      // 4 PIL PROGRES REKAPITULASI
      '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px;">' +
        '<div id="offMetricSublim" style="background:#ffedd5;color:#c2410c;padding:8px 12px;border-radius:8px;font-size:11px;font-weight:700;text-align:center;">' +
          '🔴 TAHAP SUBLIMASI: ' + metrics.sublimDone + ' / ' + metrics.sublimTotal + ' Selesai' +
        '</div>' +
        '<div id="offMetricQc" style="background:#fee2e2;color:#b91c1c;padding:8px 12px;border-radius:8px;font-size:11px;font-weight:700;text-align:center;">' +
          '🔴 INSPEKSI QC MEJA: ' + metrics.qcDone + ' / ' + metrics.qcTotal + ' Selesai' +
        '</div>' +
        '<div id="offMetricPack" style="background:#e0e7ff;color:#4338ca;padding:8px 12px;border-radius:8px;font-size:11px;font-weight:700;text-align:center;">' +
          '🔵 PACKING POLYBAG: ' + metrics.packingDone + ' / ' + metrics.packingTotal + ' Selesai' +
        '</div>' +
        '<div id="offMetricSisa" style="background:#f1f5f9;color:var(--text-main);padding:8px 12px;border-radius:8px;font-size:11px;font-weight:700;text-align:center;">' +
          '⚪ SISA ANTREAN JAHIT: ' + metrics.sisaJahit + ' Pcs Belum' +
        '</div>' +
      '</div>' +

      // TOOLBAR AKSI EKSEKUSI
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">' +
        '<div>' +
          '<h3 style="font-size:14px;font-weight:800;color:var(--text-main);margin:0;">' +
            'Data Nameset & Eksekusi Operator (' + players.length + ' Baris Terdaftar)' +
          '</h3>' +
          '<small style="color:var(--text-muted);">Sistem Toggle 2-Arah Terkunci Per Bagian • Sinkron Real-Time ke Server</small>' +
        '</div>' +
        ((players.length > 0 && (perms.canSublim || perms.canQc || perms.canPacking)) ?
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<span id="wsOffSelCount" style="font-size:11.5px;font-weight:700;color:var(--primary);background:#eef2ff;padding:3px 9px;border-radius:999px;">0 dipilih</span>' +
            (perms.canSublim ? '<button type="button" class="btn btn-sm ws-off-bulk-btn" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;font-weight:700;" disabled onclick="handleBulkOfflineStep(this, \'sublim\')">✔ Sublim Tercentang</button>' : '') +
            (perms.canQc ? '<button type="button" class="btn btn-sm ws-off-bulk-btn" style="background:#fef2f2;color:#b91c1c;border:1px solid #fca5a5;font-weight:700;" disabled onclick="handleBulkOfflineStep(this, \'qc\')">✔ QC Tercentang</button>' : '') +
            (perms.canPacking ? '<button type="button" class="btn btn-sm ws-off-bulk-btn" style="background:#eef2ff;color:#4338ca;border:1px solid #a5b4fc;font-weight:700;" disabled onclick="handleBulkOfflineStep(this, \'packing\')">✔ Packing Tercentang</button>' : '') +
          '</div>' : '') +
      '</div>' +

      // TABEL CHECKLIST PEMAIN
      '<div class="table-responsive" style="border:1px solid var(--border-color);border-radius:10px;overflow:hidden;">' +
        '<table class="checklist-table">' +
          '<thead>' +
            '<tr>' +
              '<th style="width:36px;text-align:center;"><input type="checkbox" id="wsOffChkAll" onchange="toggleAllOfflinePlayers(this.checked)" style="width:16px;height:16px;cursor:pointer;" title="Centang Semua Pemain"></th>' +
              '<th>NO</th>' +
              '<th>NAMA DI BAJU (NAMESET)</th>' +
              '<th>NO PUNGGUNG</th>' +
              '<th>UKURAN</th>' +
              '<th>LENGAN</th>' +
              '<th>KETERANGAN KHUSUS</th>' +
              '<th style="text-align:center;">STEP 1: SUBLIMASI</th>' +
              '<th style="text-align:center;">STEP 2: QC JAHIT</th>' +
              '<th style="text-align:center;">STEP 3: PACKING</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>';

  var lockPlyAttr = ' disabled style="cursor:not-allowed;opacity:0.6;" title="Terkunci: Khusus petugas bagian terkait"';

  if (players.length === 0) {
    html += '<tr><td colspan="10" style="text-align:center;padding:24px;color:var(--text-muted);">Belum ada daftar nameset pemain untuk PO ini.</td></tr>';
  } else {
    for (var pl = 0; pl < players.length; pl++) {
      var ply = players[pl];
      html += 
        '<tr>' +
          '<td style="text-align:center;"><input type="checkbox" class="ws-off-chk" data-ns-id="' + escExcelHtml_(ply.namesetId) + '" onchange="syncOfflineBulkState()" style="width:16px;height:16px;cursor:pointer;"></td>' +
          '<td><strong>' + ply.noUrut + '</strong></td>' +
          '<td><strong style="font-size:13px;color:var(--text-main);">' + ply.namaPemain + '</strong></td>' +
          '<td><span style="font-size:14px;font-weight:800;color:var(--primary);">' + ply.nomorPunggung + '</span></td>' +
          '<td>' + ply.ukuran + '</td>' +
          '<td><span class="floor-card-badge" style="' + (ply.lengan.indexOf('Kiper') !== -1 ? 'background:#e0e7ff;color:#4338ca;font-weight:700;' : '') + '">' + ply.lengan + '</span></td>' +
          '<td style="color:var(--text-muted);font-size:11px;">' + ply.keterangan + '</td>' +

          // TOGGLE STEP 1: SUBLIMASI
          '<td style="text-align:center;">' +
            '<button id="btnOffSub_' + escExcelHtml_(ply.namesetId) + '" class="btn-step-toggle ' + (ply.stepSublim ? 'done-sublim' : '') + '" ' +
              (perms.canSublim ? 'onclick="togglePlayerChecklist(this, \'' + ply.namesetId + '\', \'sublim\')"' : lockPlyAttr) + '>' +
              (ply.stepSublim ? '✔ SUBLIM OK' : '○ Sublim') +
            '</button>' +
          '</td>' +

          // TOGGLE STEP 2: QC JAHIT
          '<td style="text-align:center;">' +
            '<button id="btnOffQc_' + escExcelHtml_(ply.namesetId) + '" class="btn-step-toggle ' + (ply.stepQC ? 'done-qc' : '') + '" ' +
              (perms.canQc ? 'onclick="togglePlayerChecklist(this, \'' + ply.namesetId + '\', \'qc\')"' : lockPlyAttr) + '>' +
              (ply.stepQC ? '✔ QC OK' : '○ Cek QC') +
            '</button>' +
          '</td>' +

          // TOGGLE STEP 3: PACKING
          '<td style="text-align:center;">' +
            '<button id="btnOffPack_' + escExcelHtml_(ply.namesetId) + '" class="btn-step-toggle ' + (ply.stepPacking ? 'done-pack' : '') + '" ' +
              (perms.canPacking ? 'onclick="togglePlayerChecklist(this, \'' + ply.namesetId + '\', \'packing\')"' : lockPlyAttr) + '>' +
              (ply.stepPacking ? '✔ PACKING OK' : '○ Packing') +
            '</button>' +
          '</td>' +
        '</tr>';
    }
  }

  html += 
          '</tbody>' +
        '</table>' +
      '</div>' +

      // FOOTER PAGINATION NAMESET
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;font-size:11px;color:var(--text-muted);">' +
        '<span>Menampilkan ' + players.length + ' Baris Nameset ' + sel.nomorPO + ' • Simpan Otomatis Sinkron ke Server</span>' +
        '<div style="display:flex;align-items:center;gap:14px;">' +
          '<span style="font-weight:700;color:var(--primary);">Halaman 1 dari 1</span>' +
          '<a href="#" onclick="switchWorksheetTab(\'offline\', \'' + sel.orderId + '\'); return false;" style="color:var(--primary);font-weight:700;text-decoration:none;">Muat Ulang Data ↺</a>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;justify-content:flex-end;align-items:center;flex-wrap:wrap;gap:12px;padding:14px 0;font-size:11px;color:var(--text-muted);border-top:1px solid var(--border-color);margin-top:20px;">' +
      '<a href="#" onclick="switchWorksheetTab(\'offline\', \'' + sel.orderId + '\'); return false;" style="color:var(--primary);font-weight:700;text-decoration:none;">Muat Ulang Data ↺</a>' +
    '</div>';

  body.innerHTML = html;
}

function getOfflineWorksheetPlayers_() {
  var d = window._offlineWorksheetData;
  if (!d) return [];
  if (d.selectedPO && Array.isArray(d.selectedPO.players)) return d.selectedPO.players;
  if (Array.isArray(d.players)) return d.players;
  return [];
}

function updateOfflineMetricsStrip_() {
  var players = getOfflineWorksheetPlayers_();
  if (!window._offlineWorksheetData) return;
  var total = players.length;
  var sDone = 0, qDone = 0, pDone = 0;
  for (var i = 0; i < players.length; i++) {
    if (players[i].stepSublim) sDone++;
    if (players[i].stepQC) qDone++;
    if (players[i].stepPacking) pDone++;
  }
  var elSub = document.getElementById('offMetricSublim');
  var elQc = document.getElementById('offMetricQc');
  var elPack = document.getElementById('offMetricPack');
  var elSisa = document.getElementById('offMetricSisa');
  if (elSub) elSub.innerHTML = '🔴 TAHAP SUBLIMASI: ' + sDone + ' / ' + total + ' Selesai';
  if (elQc) elQc.innerHTML = '🔴 INSPEKSI QC MEJA: ' + qDone + ' / ' + total + ' Selesai';
  if (elPack) elPack.innerHTML = '🔵 PACKING POLYBAG: ' + pDone + ' / ' + total + ' Selesai';
  if (elSisa) elSisa.innerHTML = '⚪ SISA ANTREAN JAHIT: ' + Math.max(0, total - qDone) + ' Pcs Belum';
}

function togglePlayerChecklist(btn, namesetId, stepKey) {
  var perms = getStagePermissions();
  if ((stepKey === 'sublim' && !perms.canSublim) || (stepKey === 'qc' && !perms.canQc) || (stepKey === 'packing' && !perms.canPacking)) {
    showToast('Akses ditolak: Khusus petugas bagian terkait.', 'error');
    return;
  }

  var cls = stepKey === 'sublim' ? 'done-sublim' : (stepKey === 'qc' ? 'done-qc' : 'done-pack');
  var okText = stepKey === 'sublim' ? '✔ SUBLIM OK' : (stepKey === 'qc' ? '✔ QC OK' : '✔ PACKING OK');
  var offText = stepKey === 'sublim' ? '○ Sublim' : (stepKey === 'qc' ? '○ Cek QC' : '○ Packing');
  var propKey = stepKey === 'sublim' ? 'stepSublim' : (stepKey === 'qc' ? 'stepQC' : 'stepPacking');

  var wasDone = btn && btn.classList.contains(cls);
  var nowDone = !wasDone;

  // Instant Visual Toggle (0 ms, tanpa reload halaman)
  if (btn) {
    if (nowDone) { btn.classList.add(cls); btn.textContent = okText; }
    else { btn.classList.remove(cls); btn.textContent = offText; }
  }
  var ply = getOfflineWorksheetPlayers_().find(function(x) {
    return x.namesetId === namesetId;
  });
  if (ply) ply[propKey] = nowDone;
  updateOfflineMetricsStrip_();

  callBackend('apiTogglePlayerStep', { namesetId: namesetId, stepKey: stepKey }).then(function(res) {
    if (res && res.poCompleted) {
      showToast(res.message, 'success');
      window.currentOfflinePO = null;
      loadProductionWorksheetOfflineView(document.getElementById('viewContainer'), null);
    }
  }).catch(function(err) {
    if (btn) {
      if (wasDone) { btn.classList.add(cls); btn.textContent = okText; }
      else { btn.classList.remove(cls); btn.textContent = offText; }
    }
    if (ply) ply[propKey] = wasDone;
    updateOfflineMetricsStrip_();
    showToast('Gagal menyimpan status: ' + (err.message || err), 'error');
  });
}

function toggleAllOfflinePlayers(checked) {
  var chks = document.querySelectorAll('.ws-off-chk');
  for (var i = 0; i < chks.length; i++) {
    chks[i].checked = !!checked;
  }
  syncOfflineBulkState();
}

function syncOfflineBulkState() {
  var chks = document.querySelectorAll('.ws-off-chk');
  var selCount = 0;
  for (var i = 0; i < chks.length; i++) {
    if (chks[i].checked) selCount++;
  }
  var allChk = document.getElementById('wsOffChkAll');
  if (allChk) {
    allChk.disabled = chks.length === 0;
    allChk.checked = (chks.length > 0 && selCount === chks.length);
    allChk.indeterminate = (selCount > 0 && selCount < chks.length);
  }
  var cntEl = document.getElementById('wsOffSelCount');
  if (cntEl) cntEl.innerText = selCount + ' dipilih';
  var btns = document.querySelectorAll('.ws-off-bulk-btn');
  for (var b = 0; b < btns.length; b++) {
    btns[b].disabled = (selCount === 0);
  }
}

function handleBulkOfflineStep(btnEl, stepKey) {
  var perms = getStagePermissions();
  if ((stepKey === 'sublim' && !perms.canSublim) || (stepKey === 'qc' && !perms.canQc) || (stepKey === 'packing' && !perms.canPacking)) {
    showToast('Akses ditolak: Khusus petugas bagian terkait.', 'error');
    return;
  }

  var chks = document.querySelectorAll('.ws-off-chk:checked');
  var players = getOfflineWorksheetPlayers_();
  var propKey = stepKey === 'sublim' ? 'stepSublim' : (stepKey === 'qc' ? 'stepQC' : 'stepPacking');
  var cls = stepKey === 'sublim' ? 'done-sublim' : (stepKey === 'qc' ? 'done-qc' : 'done-pack');
  var okText = stepKey === 'sublim' ? '✔ SUBLIM OK' : (stepKey === 'qc' ? '✔ QC OK' : '✔ PACKING OK');
  var btnPrefix = stepKey === 'sublim' ? 'btnOffSub_' : (stepKey === 'qc' ? 'btnOffQc_' : 'btnOffPack_');

  var plyMap = {};
  players.forEach(function(p) { plyMap[p.namesetId] = p; });

  var targets = [];
  for (var i = 0; i < chks.length; i++) {
    var nsId = chks[i].getAttribute('data-ns-id');
    var ply = plyMap[nsId];
    if (ply && !ply[propKey]) targets.push(ply);
  }

  if (targets.length === 0) {
    showToast('Semua pemain yang dicentang sudah selesai pada tahap ' + stepKey.toUpperCase() + '.', 'info');
    return;
  }
  if (!confirm('Tandai ' + targets.length + ' pemain tercentang sekaligus sebagai ' + okText + '?')) return;

  var origLabel = btnEl ? btnEl.innerHTML : '';
  var allBtns = document.querySelectorAll('.ws-off-bulk-btn');
  for (var k = 0; k < allBtns.length; k++) allBtns[k].disabled = true;

  var anyPoCompleted = false;
  var completedMsg = '';

  runSequentialTasks_(targets, function(ply, idx, total) {
    if (btnEl) btnEl.innerText = '⏳ ' + (idx + 1) + '/' + total + '...';
    return callBackend('apiTogglePlayerStep', { namesetId: ply.namesetId, stepKey: stepKey }).then(function(res) {
      ply[propKey] = true;
      var rowBtn = document.getElementById(btnPrefix + ply.namesetId);
      if (rowBtn) {
        rowBtn.classList.add(cls);
        rowBtn.textContent = okText;
      }
      updateOfflineMetricsStrip_();
      if (res && res.poCompleted) {
        anyPoCompleted = true;
        completedMsg = res.message || '';
      }
    });
  }).then(function(summary) {
    if (btnEl) btnEl.innerHTML = origLabel;
    toggleAllOfflinePlayers(false);
    if (anyPoCompleted) {
      showToast(completedMsg || 'Semua pemain selesai & PO otomatis ditandai Selesai!', 'success');
      window.currentOfflinePO = null;
      loadProductionWorksheetOfflineView(document.getElementById('viewContainer'), null);
      return;
    }
    if (summary.errors.length > 0) {
      showToast('Berhasil ' + summary.okCount + ' baris, gagal ' + summary.errors.length + ' baris.', 'warning');
    } else {
      showToast('✅ ' + summary.okCount + ' pemain berhasil ditandai ' + okText + '!', 'success');
    }
  });
}

// ============================================================================
// 4. CUTTING BAHAN & INVENTORY SINKRONISASI KAIN (KG)
// ============================================================================
window.cuttingFilterState = window.cuttingFilterState || { periode: '30d', search: '', onlyLow: false, stockPage: 1, stockPageSize: 25, histPage: 1, histPageSize: 25 };

function setCuttingPeriode(val) {
  window.cuttingFilterState.periode = val || '30d';
  window.cuttingFilterState.stockPage = 1;
  window.cuttingFilterState.histPage = 1;
  loadCuttingView(document.getElementById('viewContainer'));
}

function toggleCuttingLowFilter() {
  window.cuttingFilterState.onlyLow = !window.cuttingFilterState.onlyLow;
  window.cuttingFilterState.stockPage = 1;
  renderCuttingTablesFromCache();
}

function onCuttingSearchChange(val) {
  window.cuttingFilterState.search = (val || '').toLowerCase().trim();
  window.cuttingFilterState.stockPage = 1;
  window.cuttingFilterState.histPage = 1;
  renderCuttingTablesFromCache();
}

function loadCuttingView(container, silent) {
  if (!container) return Promise.resolve();
  var st = window.cuttingFilterState || { periode: '30d', search: '', onlyLow: false };
  var isSilent = !!(silent && document.getElementById('cuttingStockBox'));
  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:12px;">' +
        '<div>' +
          '<h3 style="margin:0;">Cutting Bahan – Pengeluaran Stok Kain (Kg)</h3>' +
          '<p style="margin:4px 0 0;font-size:12px;color:var(--text-muted);">Pantau stok fisik kain, tren pemakaian harian, dan riwayat pemotongan produksi.</p>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<select class="select-control" onchange="setCuttingPeriode(this.value)" style="min-width:140px;">' +
            '<option value="today"' + (st.periode === 'today' ? ' selected' : '') + '>Hari Ini</option>' +
            '<option value="7d"' + (st.periode === '7d' ? ' selected' : '') + '>7 Hari Terakhir</option>' +
            '<option value="30d"' + (st.periode === '30d' ? ' selected' : '') + '>30 Hari Terakhir</option>' +
            '<option value="all"' + (st.periode === 'all' ? ' selected' : '') + '>Semua Periode</option>' +
          '</select>' +
          '<input type="text" class="input-control" placeholder="Cari kain / no. order..." value="' + (st.search || '').replace(/"/g, '&quot;') + '" oninput="onCuttingSearchChange(this.value)" style="width:185px;">' +
          '<button class="btn btn-primary" onclick="openCuttingModal()">' +
            '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Catat Pengeluaran Kain' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div id="cuttingKpiGrid" class="metrics-grid" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat KPI Cutting...</div></div>' +
    '</div>' +
    '<div id="cuttingChartsGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px;"></div>' +
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="padding-bottom:12px;">' +
        '<h4 style="margin:0;font-size:14px;">📦 Master Stok Kain Fisik &amp; Pemakaian</h4>' +
        '<span id="cuttingLowBadgeInfo" style="font-size:11px;color:var(--text-muted);"></span>' +
      '</div>' +
      '<div class="table-responsive" id="cuttingStockBox">' +
        '<p style="padding:24px;color:var(--text-muted);">Memuat stok kain fisik saat ini...</p>' +
      '</div>' +
    '</div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="padding-bottom:12px;">' +
        '<h4 style="margin:0;font-size:14px;">✂️ Riwayat Pengeluaran Kain (Mutasi Cutting)</h4>' +
        '<span id="cuttingHistoryCount" style="font-size:11px;color:var(--text-muted);"></span>' +
      '</div>' +
      '<div class="table-responsive" id="cuttingHistoryBox">' +
        '<p style="padding:24px;color:var(--text-muted);">Memuat riwayat pemotongan kain...</p>' +
      '</div>' +
    '</div>';
  }

  return callBackend('apiGetCuttingDashboard', { periode: st.periode }).then(function(res) {
    if (!res) return;
    window.cachedCuttingData = res;
    window.cachedCuttingKainList = res.kainList || [];
    window.cachedCuttingActiveOrders = res.activeOrders || [];
    renderCuttingKPIAndCharts(res);
    renderCuttingTablesFromCache();
  });
}

function renderCuttingKPIAndCharts(res) {
  var k = res.kpi || {};
  var kpiGrid = document.getElementById('cuttingKpiGrid');
  var chartsGrid = document.getElementById('cuttingChartsGrid');
  var st = window.cuttingFilterState || {};
  var periodeLbl = st.periode === 'today' ? 'Hari Ini' : (st.periode === '7d' ? '7 Hari' : (st.periode === '30d' ? '30 Hari' : 'Semua'));

  if (kpiGrid) {
    var topName = k.topKain ? k.topKain.namaBarang : 'Belum ada data';
    var topKg = k.topKain ? (k.topKain.terpakaiKg + ' Kg terpakai') : '0 Kg';
    kpiGrid.innerHTML =
      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple">🧵</div>' +
          '<span class="badge-trend">' + (k.totalVarianKain || 0) + ' Jenis Kain</span>' +
        '</div>' +
        '<div class="metric-title">Total Stok Kain Gudang</div>' +
        '<div class="metric-value">' + (k.totalStokKg || 0).toLocaleString('id-ID') + ' <span style="font-size:14px;font-weight:600;">Kg</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Akumulasi seluruh stok kain aktif</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box orange">✂️</div>' +
          '<span class="badge-trend" style="background:#ffedd5;color:#c2410c;">' + periodeLbl + '</span>' +
        '</div>' +
        '<div class="metric-title">Total Kain Terpakai</div>' +
        '<div class="metric-value">' + (k.totalKeluarKg || 0).toLocaleString('id-ID') + ' <span style="font-size:14px;font-weight:600;">Kg</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + (k.totalTransaksi || 0) + ' kali transaksi potong kain</div>' +
      '</div>' +

      '<div class="metric-card" onclick="toggleCuttingLowFilter()" style="cursor:pointer;" title="Klik untuk filter kain stok menipis">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box ' + ((k.lowStockCount || 0) > 0 ? 'orange' : 'green') + '">⚠️</div>' +
          '<span class="badge-trend" style="background:' + ((k.lowStockCount || 0) > 0 ? '#fee2e2;color:#dc2626' : '#dcfce7;color:#15803d') + ';">≤ ' + (k.lowThreshold || 20) + ' Kg</span>' +
        '</div>' +
        '<div class="metric-title">Peringatan Stok Menipis</div>' +
        '<div class="metric-value" style="color:' + ((k.lowStockCount || 0) > 0 ? '#dc2626' : '#16a34a') + ';">' + (k.lowStockCount || 0) + ' <span style="font-size:14px;font-weight:600;">Kain</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Klik untuk filter kain perlu restock</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box green">🔥</div>' +
          '<span class="badge-trend" style="background:#ede9fe;color:#6d28d9;">Top Pemakaian</span>' +
        '</div>' +
        '<div class="metric-title">Kain Paling Banyak Dipakai</div>' +
        '<div class="metric-value" style="font-size:18px;line-height:1.3;">' + topName + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + topKg + ' (' + periodeLbl + ')</div>' +
      '</div>';
  }

  if (chartsGrid) {
    // Chart 1: Area-Line Tren Pemakaian Kain Harian (Kg)
    var trend = res.dailyTrend || [];
    var trendHtml = '';
    if (trend.length === 0) {
      trendHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada transaksi cutting pada periode ini.</p>';
    } else {
      var w = 480, h = 155, padL = 18, padR = 18, padT = 18, padB = 26;
      var plotW = w - padL - padR;
      var plotH = h - padT - padB;
      var maxKg = 1;
      for (var t = 0; t < trend.length; t++) {
        if (trend[t].kg > maxKg) maxKg = trend[t].kg;
      }
      var pts = [];
      for (var i = 0; i < trend.length; i++) {
        var x = trend.length === 1 ? (padL + plotW / 2) : (padL + (i / (trend.length - 1)) * plotW);
        var y = padT + plotH - ((trend[i].kg / maxKg) * plotH);
        pts.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, label: trend[i].label, kg: trend[i].kg });
      }
      var linePath = pts.map(function(p, idx) { return (idx === 0 ? 'M ' : 'L ') + p.x + ' ' + p.y; }).join(' ');
      var areaPath = linePath + ' L ' + pts[pts.length - 1].x + ' ' + (padT + plotH) + ' L ' + pts[0].x + ' ' + (padT + plotH) + ' Z';
      var dotsSvg = pts.map(function(p) {
        return '<circle cx="' + p.x + '" cy="' + p.y + '" r="3.5" fill="#7c3aed" stroke="#fff" stroke-width="1.5"><title>' + p.label + ': ' + p.kg + ' Kg</title></circle>';
      }).join('');
      var lblStep = Math.max(1, Math.ceil(pts.length / 6));
      var xLabels = pts.map(function(p, idx) {
        if (idx % lblStep !== 0 && idx !== pts.length - 1) return '';
        return '<text x="' + p.x + '" y="' + (h - 6) + '" text-anchor="middle" font-size="10" fill="#64748b">' + p.label + '</text>';
      }).join('');

      trendHtml =
        '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
          '<defs><linearGradient id="cutAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#8b5cf6" stop-opacity="0.32"/>' +
            '<stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.02"/>' +
          '</linearGradient></defs>' +
          '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1"/>' +
          '<path d="' + areaPath + '" fill="url(#cutAreaGrad)"/>' +
          '<path d="' + linePath + '" fill="none" stroke="#7c3aed" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
          dotsSvg + xLabels +
        '</svg>';
    }

    // Chart 2: Komparasi Stok Tersedia vs Terpakai per Jenis Kain
    var kainList = res.kainList || [];
    var barHtml = '';
    if (kainList.length === 0) {
      barHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada master kain.</p>';
    } else {
      var maxVal = 1;
      for (var j = 0; j < kainList.length; j++) {
        var sumV = (kainList[j].stok || 0) + (kainList[j].terpakaiKg || 0);
        if (sumV > maxVal) maxVal = sumV;
      }
      barHtml = kainList.map(function(it) {
        var stokPct = Math.min(100, Math.round(((it.stok || 0) / maxVal) * 100));
        var usePct = Math.min(100, Math.round(((it.terpakaiKg || 0) / maxVal) * 100));
        return '<div style="margin-bottom:12px;">' +
          '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">' +
            '<strong>' + it.namaBarang + ' <span style="color:var(--text-muted);font-weight:400;">(' + it.kodeBarang + ')</span></strong>' +
            '<span style="font-size:11px;">Stok: <strong style="color:#16a34a;">' + it.stok + ' Kg</strong> • Pakai: <strong style="color:#ea580c;">' + it.terpakaiKg + ' Kg</strong></span>' +
          '</div>' +
          '<div style="height:10px;background:#f1f5f9;border-radius:999px;overflow:hidden;display:flex;">' +
            '<div style="width:' + stokPct + '%;background:linear-gradient(90deg,#22c55e,#16a34a);" title="Sisa Stok: ' + it.stok + ' Kg"></div>' +
            '<div style="width:' + usePct + '%;background:linear-gradient(90deg,#fb923c,#ea580c);" title="Terpakai: ' + it.terpakaiKg + ' Kg"></div>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    chartsGrid.innerHTML =
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;">📈 Tren Pemakaian Kain Harian (Kg)</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Periode: ' + periodeLbl + '</span>' +
        '</div>' +
        trendHtml +
      '</div>' +
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;">📊 Stok Tersedia vs Terpakai per Kain</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);"><span style="color:#16a34a;">●</span> Stok &nbsp; <span style="color:#ea580c;">●</span> Terpakai</span>' +
        '</div>' +
        '<div style="max-height:175px;overflow-y:auto;padding-right:4px;">' + barHtml + '</div>' +
      '</div>';
  }
}

function renderCuttingTablesFromCache() {
  var res = window.cachedCuttingData;
  if (!res) return;
  var st = window.cuttingFilterState || { search: '', onlyLow: false };
  var q = st.search || '';
  var lowThreshold = (res.kpi && res.kpi.lowThreshold) || 20;

  var box = document.getElementById('cuttingStockBox');
  var lowBadgeInfo = document.getElementById('cuttingLowBadgeInfo');
  if (lowBadgeInfo) {
    lowBadgeInfo.innerHTML = st.onlyLow
      ? '<span style="color:#dc2626;font-weight:700;">Filter aktif: Stok ≤ ' + lowThreshold + ' Kg</span> • <a href="javascript:void(0)" onclick="toggleCuttingLowFilter()" style="color:var(--primary);">Tampilkan semua</a>'
      : 'Batas stok menipis: ≤ ' + lowThreshold + ' Kg';
  }

  if (box) {
    var items = (res.kainList || []).filter(function(it) {
      if (st.onlyLow && it.stok > lowThreshold) return false;
      if (q && (it.namaBarang || '').toLowerCase().indexOf(q) === -1 && (it.kodeBarang || '').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });

    if (items.length === 0) {
      box.innerHTML = '<p style="padding: 24px; color: var(--text-muted);">Tidak ada data kain yang cocok dengan filter.</p>';
    } else {
      var cutStockState = { page: st.stockPage || 1, pageSize: st.stockPageSize || 25 };
      var cutStockSlice = getClientPageSlice(items, cutStockState);
      st.stockPage = cutStockSlice.page;
      st.stockPageSize = cutStockSlice.pageSize;

      var html = '<table class="data-table"><thead><tr>' +
        '<th>Kode Kain</th>' +
        '<th>Jenis Kain</th>' +
        '<th>Stok Fisik Saat Ini</th>' +
        '<th>Terpakai (Periode)</th>' +
        '<th>Status Stok</th>' +
        '<th>Aksi Cepat</th>' +
        '</tr></thead><tbody>';

      for (var i = 0; i < cutStockSlice.pageItems.length; i++) {
        var it = cutStockSlice.pageItems[i];
        var statusBadge = it.stok <= 10
          ? '<span class="status-pill" style="background:#fee2e2;color:#dc2626;">Kritis</span>'
          : (it.stok <= lowThreshold
              ? '<span class="status-pill" style="background:#fef3c7;color:#b45309;">Menipis</span>'
              : '<span class="status-pill success">Aman</span>');

        html += '<tr>' +
          '<td class="cell-highlight">' + it.kodeBarang + '</td>' +
          '<td><strong>' + it.namaBarang + '</strong></td>' +
          '<td><span style="font-size:15px;font-weight:700;color:#0f172a;">' + it.stok + '</span> <small style="color:var(--text-muted);">' + it.satuan + '</small></td>' +
          '<td><span style="font-weight:600;color:#ea580c;">' + (it.terpakaiKg || 0) + ' Kg</span></td>' +
          '<td>' + statusBadge + '</td>' +
          '<td><button class="btn btn-secondary btn-sm" onclick="openCuttingModal(\'' + it.barangId + '\', \'' + String(it.namaBarang || '').replace(/'/g, "\\'") + '\')">Potong Kain</button></td>' +
        '</tr>';
      }
      html += '</tbody></table>' +
        buildArteesPaginationHtml({
          key: 'cuttingStock',
          page: cutStockSlice.page,
          pageSize: cutStockSlice.pageSize,
          totalItems: cutStockSlice.totalItems,
          totalPages: cutStockSlice.totalPages,
          onChange: function(p, sz) {
            window.cuttingFilterState.stockPage = p;
            window.cuttingFilterState.stockPageSize = sz;
            renderCuttingTablesFromCache();
          }
        });
      box.innerHTML = html;
    }
  }

  var histBox = document.getElementById('cuttingHistoryBox');
  var histCount = document.getElementById('cuttingHistoryCount');
  if (histBox) {
    var hist = (res.history || []).filter(function(h) {
      if (!q) return true;
      var hay = ((h.namaBarang || '') + ' ' + (h.kodeBarang || '') + ' ' + (h.refTransaksi || '') + ' ' + (h.operator || '') + ' ' + (h.catatan || '')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    if (histCount) histCount.textContent = hist.length + ' catatan ditampilkan';

    if (hist.length === 0) {
      histBox.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Belum ada riwayat pengeluaran kain pada periode ini.</p>';
    } else {
      var cutHistState = { page: st.histPage || 1, pageSize: st.histPageSize || 25 };
      var cutHistSlice = getClientPageSlice(hist, cutHistState);
      st.histPage = cutHistSlice.page;
      st.histPageSize = cutHistSlice.pageSize;

      var canEditMutasi = getStagePermissions().canSeeFinance;
      var hHtml = '<table class="data-table"><thead><tr>' +
        '<th>Tanggal</th>' +
        '<th>Jenis Kain</th>' +
        '<th>Keluar (Kg)</th>' +
        '<th>No. Order / Tujuan</th>' +
        '<th>Operator</th>' +
        '<th>Catatan</th>' +
        (canEditMutasi ? '<th style="width:120px;">Aksi</th>' : '') +
        '</tr></thead><tbody>';

      for (var k = 0; k < cutHistSlice.pageItems.length; k++) {
        var r = cutHistSlice.pageItems[k];
        hHtml += '<tr>' +
          '<td>' + r.tanggal + '</td>' +
          '<td><strong>' + r.namaBarang + '</strong> <small style="color:var(--text-muted);">(' + r.kodeBarang + ')</small></td>' +
          '<td><span style="font-weight:700;color:#dc2626;">-' + r.jumlahKg + ' Kg</span></td>' +
          '<td><span class="status-pill sublim">' + r.refTransaksi + '</span></td>' +
          '<td>' + r.operator + '</td>' +
          '<td style="font-size:12px;color:var(--text-muted);">' + r.catatan + '</td>' +
          (canEditMutasi ? buildMutasiActionCellHtml_(r, 'cutting') : '') +
        '</tr>';
      }
      hHtml += '</tbody></table>' +
        buildArteesPaginationHtml({
          key: 'cuttingHist',
          page: cutHistSlice.page,
          pageSize: cutHistSlice.pageSize,
          totalItems: cutHistSlice.totalItems,
          totalPages: cutHistSlice.totalPages,
          onChange: function(p, sz) {
            window.cuttingFilterState.histPage = p;
            window.cuttingFilterState.histPageSize = sz;
            renderCuttingTablesFromCache();
          }
        });
      histBox.innerHTML = hHtml;
    }
  }
}

window.invFilterState = window.invFilterState || { kategori: 'all', status: 'all', search: '', itemPage: 1, itemPageSize: 25, mutasiPage: 1, mutasiPageSize: 25 };

function onInvFilterChange(key, val) {
  window.invFilterState[key] = val;
  window.invFilterState.itemPage = 1;
  window.invFilterState.mutasiPage = 1;
  renderInventoryTablesFromCache();
}

function toggleInvLowStockFilter() {
  window.invFilterState.status = (window.invFilterState.status === 'low') ? 'all' : 'low';
  window.invFilterState.itemPage = 1;
  var sel = document.getElementById('invStatusFilter');
  if (sel) sel.value = window.invFilterState.status;
  renderInventoryTablesFromCache();
}

function loadInventoryView(container, silent) {
  if (!container) return Promise.resolve();
  var st = window.invFilterState || { kategori: 'all', status: 'all', search: '' };
  var isSilent = !!(silent && document.getElementById('inventoryFullBox'));

  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:12px;">' +
        '<div>' +
          '<h3 style="margin:0;">Master Persediaan &amp; Gudang Bahan</h3>' +
          '<p style="margin:4px 0 0;font-size:12px;color:var(--text-muted);">Pantau total nilai aset gudang, komposisi kategori, status stok aman/kritis, dan riwayat mutasi barang.</p>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<select id="invKategoriFilter" class="select-control" onchange="onInvFilterChange(\'kategori\', this.value)" style="min-width:145px;">' +
            '<option value="all">Semua Kategori</option>' +
          '</select>' +
          '<select id="invStatusFilter" class="select-control" onchange="onInvFilterChange(\'status\', this.value)" style="min-width:140px;">' +
            '<option value="all"' + (st.status === 'all' ? ' selected' : '') + '>Semua Status</option>' +
            '<option value="low"' + (st.status === 'low' ? ' selected' : '') + '>Menipis / Kritis</option>' +
            '<option value="Aman"' + (st.status === 'Aman' ? ' selected' : '') + '>Stok Aman</option>' +
          '</select>' +
          '<input type="text" class="input-control" placeholder="Cari kode / nama barang..." value="' + (st.search || '').replace(/"/g, '&quot;') + '" oninput="onInvFilterChange(\'search\', this.value)" style="width:185px;">' +
          '<button class="btn btn-primary" onclick="openInventoryModal()">' +
            '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Tambah Barang / Kain' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div id="invKpiGrid" class="metrics-grid" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat KPI Persediaan...</div></div>' +
    '</div>' +
    '<div id="invChartsGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px;"></div>' +
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="padding-bottom:12px;flex-wrap:wrap;gap:8px;">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button id="invSubBtnMaster" class="btn btn-sm btn-primary" onclick="switchInvSubTab(\'master\')">📦 Master Bahan Baku</button>' +
          '<button id="invSubBtnRetur" class="btn btn-sm btn-secondary" onclick="switchInvSubTab(\'retur\')">↩️ Stok Barang Jadi (Ex-Retur)</button>' +
        '</div>' +
        '<span id="invTableCountInfo" style="font-size:11px;color:var(--text-muted);"></span>' +
      '</div>' +
      '<div class="table-responsive" id="inventoryFullBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Memuat inventaris gudang...</p>' +
      '</div>' +
    '</div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="padding-bottom:12px;">' +
        '<h4 style="margin:0;font-size:14px;">🔄 Riwayat Mutasi Gudang Terbaru (Masuk &amp; Keluar)</h4>' +
        '<span id="invMutasiCountInfo" style="font-size:11px;color:var(--text-muted);"></span>' +
      '</div>' +
      '<div class="table-responsive" id="inventoryMutasiBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Memuat riwayat mutasi...</p>' +
      '</div>' +
    '</div>';
  }

  return Promise.all([
    callBackend('apiGetInventoryDashboard', {}),
    callBackend('apiGetReturStock', '')
  ]).then(function(results) {
    var res = results[0];
    var retRes = results[1] || { kpi: {}, items: [] };
    if (!res) return;
    window.cachedInventoryDashboard = res;
    window.cachedInventoryList = res.items || [];
    window.cachedReturStockData = retRes;

    var retBtn = document.getElementById('invSubBtnRetur');
    if (retBtn && retRes.kpi) {
      retBtn.innerHTML = '↩️ Stok Barang Jadi (Ex-Retur: ' + (retRes.kpi.siapJualPcs || 0) + ' Pcs)';
    }

    var katSel = document.getElementById('invKategoriFilter');
    if (katSel) {
      var cats = (res.categoryBreakdown || []).map(function(c) { return c.kategori; });
      katSel.innerHTML = '<option value="all">Semua Kategori</option>' + cats.map(function(c) {
        return '<option value="' + c + '"' + (st.kategori === c ? ' selected' : '') + '>' + c + '</option>';
      }).join('');
    }

    renderInventoryKPIAndCharts(res);
    if (window.invSubTab === 'retur') renderReturStockTable();
    else renderInventoryTablesFromCache();
  });
}

function switchInvSubTab(tab) {
  window.invSubTab = tab || 'master';
  var b1 = document.getElementById('invSubBtnMaster');
  var b2 = document.getElementById('invSubBtnRetur');
  if (b1) b1.className = 'btn btn-sm ' + (window.invSubTab === 'master' ? 'btn-primary' : 'btn-secondary');
  if (b2) b2.className = 'btn btn-sm ' + (window.invSubTab === 'retur' ? 'btn-primary' : 'btn-secondary');
  if (window.invSubTab === 'retur') renderReturStockTable();
  else renderInventoryTablesFromCache();
}

function renderReturStockTable() {
  var box = document.getElementById('inventoryFullBox');
  var countInfo = document.getElementById('invTableCountInfo');
  var data = window.cachedReturStockData || { kpi: {}, items: [] };
  if (!box) return;
  var b1 = document.getElementById('invSubBtnMaster');
  var b2 = document.getElementById('invSubBtnRetur');
  if (b1) b1.className = 'btn btn-sm btn-secondary';
  if (b2) b2.className = 'btn btn-sm btn-primary';

  var k = data.kpi || {};
  var items = data.items || [];
  if (countInfo) {
    countInfo.innerHTML = 'Siap Jual: <strong style="color:#0f766e;">' + (k.siapJualPcs || 0) + ' Pcs</strong> • Terjual Ulang: <strong style="color:#16a34a;">' + (k.terjualUlangPcs || 0) + ' Pcs (Rp ' + (k.terjualUlangOmzet || 0).toLocaleString('id-ID') + ')</strong>';
  }

  if (items.length === 0) {
    box.innerHTML = '<p style="padding:24px;color:var(--text-muted);text-align:center;">Belum ada stok barang jadi ex-retur marketplace.</p>';
    return;
  }

  box.innerHTML = '<table class="data-table"><thead><tr><th>Tgl Retur</th><th>Ex Order</th><th>Foto &amp; Artikel</th><th>Ukuran</th><th>Sisa Stok</th><th>Est. Harga</th><th>Alasan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
    items.map(function(it) {
      var pill = it.status === 'Siap Jual' ? 'success' : (it.status === 'Rusak' ? 'qc' : 'sublim');
      var safeTitle = String(it.namaModel || '').replace(/'/g, "\\'");
      var thumbHtml = it.fotoDepan
        ? '<img src="' + it.fotoDepan + '" onclick="openReturPhotoPreview(\'' + String(it.fotoDepan).replace(/'/g, "\\'") + '\', \'' + safeTitle + '\')" title="Klik untuk perbesar foto depan" style="width:48px;height:48px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;cursor:pointer;flex-shrink:0;background:#fff;">'
        : '<button type="button" onclick="openUploadReturPhotoModal(\'' + it.returId + '\', \'' + safeTitle + '\')" title="Upload Foto Depan (Maks 1 MB)" style="width:48px;height:48px;border-radius:8px;border:1.5px dashed #cbd5e1;background:#f8fafc;color:#64748b;font-size:10px;cursor:pointer;flex-shrink:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">📷<span>Foto</span></button>';

      return '<tr>' +
        '<td>' + it.tanggalRetur + '</td>' +
        '<td class="cell-highlight">' + it.noOrder + '<div style="font-size:11px;color:var(--text-muted);">' + it.pelanggan + '</div></td>' +
        '<td>' +
          '<div style="display:flex;align-items:center;gap:10px;">' +
            thumbHtml +
            '<div><strong>' + it.namaModel + '</strong><div style="font-size:11px;color:var(--text-muted);">' + it.bahan + '</div></div>' +
          '</div>' +
        '</td>' +
        '<td><strong>' + it.ukuran + '</strong></td>' +
        '<td><strong style="color:' + (it.qtySisa > 0 ? '#0f766e' : '#64748b') + ';">' + it.qtySisa + ' / ' + it.qtyAwal + ' Pcs</strong></td>' +
        '<td>Rp ' + (it.hargaEst || 0).toLocaleString('id-ID') + (it.hargaJualUlang > 0 ? '<div style="font-size:10px;color:#16a34a;">Terjual: Rp ' + it.hargaJualUlang.toLocaleString('id-ID') + '</div>' : '') + '</td>' +
        '<td style="font-size:12px;">' + it.alasanRetur + '</td>' +
        '<td><span class="status-pill ' + pill + '">' + it.status + '</span></td>' +
        '<td><div style="display:flex;gap:4px;flex-wrap:wrap;">' +
          (it.qtySisa > 0 ? '<button class="btn btn-primary btn-sm" onclick="openJualUlangReturModal(\'' + it.returId + '\')">💰 Jual Ulang</button>' : '') +
          '<button class="btn btn-secondary btn-sm" onclick="openUploadReturPhotoModal(\'' + it.returId + '\', \'' + safeTitle + '\')" title="Ganti / Upload Foto Depan">📷</button>' +
          (it.qtySisa > 0 ? '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleMarkReturRusak(\'' + it.returId + '\', \'' + safeTitle + '\')">Rusak</button>' : '') +
        '</div></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';
}

function openReturPhotoPreview(url, title) {
  var html =
    '<div class="modal-card" style="max-width:540px;width:95vw;">' +
      '<div class="modal-header"><h3>🖼️ Foto Depan: ' + (title || 'Produk Retur') + '</h3><button class="btn-icon btn-secondary" onclick="closeModal()">✕</button></div>' +
      '<div class="modal-body" style="text-align:center;background:#f8fafc;">' +
        '<img src="' + url + '" style="max-width:100%;max-height:68vh;border-radius:12px;object-fit:contain;box-shadow:0 6px 20px rgba(0,0,0,0.1);">' +
      '</div>' +
    '</div>';
  openModal(html);
}

function openUploadReturPhotoModal(returId, model) {
  var html =
    '<div class="modal-card" style="max-width:440px;">' +
      '<div class="modal-header"><h3>📷 Upload Foto Depan Retur</h3><button class="btn-icon btn-secondary" onclick="closeModal()">✕</button></div>' +
      '<div class="modal-body">' +
        '<p style="font-size:12px;color:var(--text-muted);margin-top:0;">Artikel: <strong>' + (model || '-') + '</strong> (Maksimal ukuran file <strong>1 MB</strong>)</p>' +
        '<form onsubmit="handleUploadReturPhoto(event, \'' + returId + '\')">' +
          '<input type="file" id="retPhotoFileInput" accept="image/*" class="input-control" style="width:100%;margin-bottom:12px;" required>' +
          '<div class="modal-footer" style="padding:10px 0 0 0;background:transparent;"><button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button><button type="submit" class="btn btn-primary" id="btnUploadReturPhoto">Unggah Foto</button></div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
}

function handleUploadReturPhoto(e, returId) {
  e.preventDefault();
  var fileEl = document.getElementById('retPhotoFileInput');
  var btn = document.getElementById('btnUploadReturPhoto');
  var file = fileEl && fileEl.files ? fileEl.files[0] : null;
  if (!file) return;
  if (file.size > 1048576) {
    showToast('Ukuran foto melebihi batas maksimal 1 MB!', 'error');
    return;
  }
  var reader = new FileReader();
  reader.onload = function(ev) {
    callBackend('apiUploadReturPhoto', {
      returId: returId,
      base64Data: ev.target.result,
      mimeType: file.type,
      filename: file.name
    }, btn).then(function(res) {
      showToast(res.message, 'success');
      closeModal();
      window.invSubTab = 'retur';
      loadInventoryView(document.getElementById('viewContainer'));
    });
  };
  reader.readAsDataURL(file);
}

function openJualUlangReturModal(returId) {
  var items = (window.cachedReturStockData && window.cachedReturStockData.items) || [];
  var it = items.find(function(x) { return x.returId === returId; });
  if (!it) return;
  var html =
    '<div class="modal-card" style="max-width:450px;">' +
      '<div class="modal-header"><h3>💰 Jual Ulang Stok Ex-Retur</h3><button class="btn-icon btn-secondary" onclick="closeModal()">✕</button></div>' +
      '<div class="modal-body">' +
        '<div style="background:#f8fafc;padding:10px 12px;border-radius:10px;border:1px solid var(--border);margin-bottom:12px;font-size:12px;">' +
          '<strong>' + it.namaModel + ' (' + it.ukuran + ')</strong> • Sisa: <strong>' + it.qtySisa + ' Pcs</strong>' +
        '</div>' +
        '<form onsubmit="handleJualUlangRetur(event, \'' + returId + '\')">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Qty Terjual (Pcs) *</label><input type="number" id="retJualQty" class="input-control" style="width:100%;" min="1" max="' + it.qtySisa + '" value="' + it.qtySisa + '" required></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Total Harga Jual (Rp) *</label><input type="number" id="retJualNominal" class="input-control" style="width:100%;" min="1000" value="' + (it.hargaEst * it.qtySisa) + '" required></div>' +
          '</div>' +
          '<div style="margin-bottom:12px;"><label style="font-size:12px;font-weight:600;">Pembeli / Keterangan</label><input type="text" id="retJualPembeli" class="input-control" style="width:100%;" placeholder="Contoh: Jual Live TikTok / Pelanggan Offline"></div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;"><button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button><button type="submit" class="btn btn-primary" id="btnSaveJualRetur">Catat Terjual &amp; Masuk Kas</button></div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
}

function handleJualUlangRetur(e, returId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveJualRetur');
  callBackend('apiJualUlangRetur', {
    returId: returId,
    qtyJual: document.getElementById('retJualQty').value,
    nominalTotal: document.getElementById('retJualNominal').value,
    pembeli: document.getElementById('retJualPembeli').value
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    window.invSubTab = 'retur';
    loadInventoryView(document.getElementById('viewContainer'));
  });
}

function handleMarkReturRusak(returId, model) {
  if (!confirm('Tandai stok retur "' + model + '" sebagai Rusak / Tidak Layak Jual?')) return;
  callBackend('apiMarkReturRusak', returId).then(function(res) {
    showToast(res.message, 'success');
    window.invSubTab = 'retur';
    loadInventoryView(document.getElementById('viewContainer'));
  });
}

function renderInventoryKPIAndCharts(res) {
  var k = res.kpi || {};
  var kpiGrid = document.getElementById('invKpiGrid');
  var chartsGrid = document.getElementById('invChartsGrid');

  if (kpiGrid) {
    kpiGrid.innerHTML =
      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple">💰</div>' +
          '<span class="badge-trend">' + (k.totalSku || 0) + ' SKU Aktif</span>' +
        '</div>' +
        '<div class="metric-title">Total Nilai Persediaan</div>' +
        '<div class="metric-value">Rp ' + (k.totalNilaiPersediaan || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Total valuasi aset bahan baku gudang</div>' +
      '</div>' +

      '<div class="metric-card" onclick="toggleInvLowStockFilter()" style="cursor:pointer;" title="Klik untuk filter barang stok menipis/kritis">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box ' + ((k.lowStockCount || 0) > 0 ? 'orange' : 'green') + '">⚠️</div>' +
          '<span class="badge-trend" style="background:' + ((k.lowStockCount || 0) > 0 ? '#fee2e2;color:#dc2626' : '#dcfce7;color:#15803d') + ';">Restock Alert</span>' +
        '</div>' +
        '<div class="metric-title">Stok Menipis / Kritis</div>' +
        '<div class="metric-value" style="color:' + ((k.lowStockCount || 0) > 0 ? '#dc2626' : '#16a34a') + ';">' + (k.lowStockCount || 0) + ' <span style="font-size:14px;font-weight:600;">Item</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Klik untuk filter item perlu PO</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box green">🧵</div>' +
          '<span class="badge-trend" style="background:#dcfce7;color:#15803d;">' + (k.kainKg || 0) + ' Kg</span>' +
        '</div>' +
        '<div class="metric-title">Aset Bahan Kain</div>' +
        '<div class="metric-value">Rp ' + (k.kainNilai || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Stok fisik kain siap cutting</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box orange">🔄</div>' +
          '<span class="badge-trend" style="background:#ede9fe;color:#6d28d9;">30 Hari</span>' +
        '</div>' +
        '<div class="metric-title">Aktivitas Mutasi Gudang</div>' +
        '<div class="metric-value">' + ((k.mutasiMasukCount || 0) + (k.mutasiKeluarCount || 0)) + ' <span style="font-size:14px;font-weight:600;">Transaksi</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Masuk: ' + (k.mutasiMasukCount || 0) + ' • Keluar: ' + (k.mutasiKeluarCount || 0) + '</div>' +
      '</div>';
  }

  if (chartsGrid) {
    // Chart 1: Donut Komposisi Nilai Persediaan per Kategori
    var cats = res.categoryBreakdown || [];
    var palette = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6'];
    var totalVal = (res.kpi && res.kpi.totalNilaiPersediaan) || 0;
    var donutHtml = '';

    if (cats.length === 0 || totalVal <= 0) {
      donutHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada data nilai persediaan.</p>';
    } else {
      var r = 46, cx = 60, cy = 60, circ = 2 * Math.PI * r;
      var offset = 0;
      var segs = cats.map(function(c, idx) {
        var frac = c.nilai / totalVal;
        var dash = frac * circ;
        var col = palette[idx % palette.length];
        var svgSeg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="transparent" stroke="' + col + '" stroke-width="18" stroke-dasharray="' + dash.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="-' + offset.toFixed(2) + '"><title>' + c.kategori + ': Rp ' + c.nilai.toLocaleString('id-ID') + ' (' + c.pct + '%)</title></circle>';
        offset += dash;
        return svgSeg;
      }).join('');

      var legendHtml = cats.map(function(c, idx) {
        var col = palette[idx % palette.length];
        return '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:6px;gap:8px;">' +
          '<span style="display:flex;align-items:center;gap:6px;"><span style="width:10px;height:10px;border-radius:3px;background:' + col + ';display:inline-block;"></span><strong>' + c.kategori + '</strong> (' + c.count + ')</span>' +
          '<span style="font-size:11px;color:var(--text-muted);">Rp ' + c.nilai.toLocaleString('id-ID') + ' <strong>(' + c.pct + '%)</strong></span>' +
        '</div>';
      }).join('');

      donutHtml =
        '<div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;">' +
          '<svg width="120" height="120" viewBox="0 0 120 120" style="transform:rotate(-90deg);flex-shrink:0;">' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="transparent" stroke="#f1f5f9" stroke-width="18"/>' +
            segs +
          '</svg>' +
          '<div style="flex:1;min-width:170px;">' + legendHtml + '</div>' +
        '</div>';
    }

    // Chart 2: Top Nilai Persediaan & Status Stok
    var topItems = (res.items || []).slice().sort(function(a, b) { return (b.nilaiPersediaan || 0) - (a.nilaiPersediaan || 0); }).slice(0, 6);
    var maxItemVal = topItems.length > 0 ? Math.max(1, topItems[0].nilaiPersediaan || 1) : 1;
    var topBarHtml = topItems.length === 0
      ? '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada data barang.</p>'
      : topItems.map(function(it) {
          var pct = Math.min(100, Math.round(((it.nilaiPersediaan || 0) / maxItemVal) * 100));
          var barCol = it.stockStatus === 'Kritis' ? '#ef4444' : (it.stockStatus === 'Menipis' ? '#f59e0b' : '#6366f1');
          return '<div style="margin-bottom:10px;">' +
            '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">' +
              '<span><strong>' + it.namaBarang + '</strong> <small style="color:var(--text-muted);">(' + it.stok + ' ' + it.satuan + ')</small></span>' +
              '<span style="font-weight:600;font-size:11px;">Rp ' + (it.nilaiPersediaan || 0).toLocaleString('id-ID') + '</span>' +
            '</div>' +
            '<div style="height:8px;background:#f1f5f9;border-radius:999px;overflow:hidden;">' +
              '<div style="width:' + pct + '%;height:100%;background:' + barCol + ';border-radius:999px;"></div>' +
            '</div>' +
          '</div>';
        }).join('');

    chartsGrid.innerHTML =
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
          '<h4 style="margin:0;font-size:14px;">🍩 Komposisi Nilai Persediaan per Kategori</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Valuasi Aset</span>' +
        '</div>' +
        donutHtml +
      '</div>' +
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
          '<h4 style="margin:0;font-size:14px;">📊 Top 6 Nilai Aset Barang &amp; Status Stok</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Berdasarkan Nilai (Rp)</span>' +
        '</div>' +
        topBarHtml +
      '</div>';
  }
}

function renderInventoryTablesFromCache() {
  var res = window.cachedInventoryDashboard;
  if (!res) return;
  var st = window.invFilterState || { kategori: 'all', status: 'all', search: '' };
  var q = (st.search || '').toLowerCase().trim();

  var box = document.getElementById('inventoryFullBox');
  var countInfo = document.getElementById('invTableCountInfo');
  if (box) {
    var items = (res.items || []).filter(function(it) {
      if (st.kategori && st.kategori !== 'all' && it.kategori !== st.kategori) return false;
      if (st.status === 'low' && it.stockStatus === 'Aman') return false;
      if (st.status === 'Aman' && it.stockStatus !== 'Aman') return false;
      if (q && (it.namaBarang || '').toLowerCase().indexOf(q) === -1 && (it.kodeBarang || '').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });

    if (countInfo) countInfo.textContent = items.length + ' dari ' + (res.items || []).length + ' item ditampilkan';

    if (items.length === 0) {
      box.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Tidak ada barang yang sesuai dengan filter.</p>';
    } else {
      var invItemState = { page: st.itemPage || 1, pageSize: st.itemPageSize || 25 };
      var invItemSlice = getClientPageSlice(items, invItemState);
      st.itemPage = invItemSlice.page;
      st.itemPageSize = invItemSlice.pageSize;

      var html = '<table class="data-table"><thead><tr>' +
        '<th>Kode</th>' +
        '<th>Nama Barang</th>' +
        '<th>Kategori</th>' +
        '<th>Stok Fisik</th>' +
        '<th>Status</th>' +
        '<th>Harga Beli Terakhir</th>' +
        '<th>Nilai Persediaan</th>' +
        '<th>Aksi</th>' +
        '</tr></thead><tbody>';

      for (var i = 0; i < invItemSlice.pageItems.length; i++) {
        var it = invItemSlice.pageItems[i];
        var stBadge = it.stockStatus === 'Kritis'
          ? '<span class="status-pill" style="background:#fee2e2;color:#dc2626;">Kritis</span>'
          : (it.stockStatus === 'Menipis'
              ? '<span class="status-pill" style="background:#fef3c7;color:#b45309;">Menipis</span>'
              : '<span class="status-pill success">Aman</span>');
        var poBtn = it.stockStatus !== 'Aman'
          ? '<button class="btn btn-secondary btn-sm" style="color:#d97706;" onclick="switchTab(\'purchasing\')" title="Buat PO Restock">+ PO</button>'
          : '';

        html += '<tr>' +
          '<td class="cell-highlight">' + it.kodeBarang + '</td>' +
          '<td><strong>' + it.namaBarang + '</strong></td>' +
          '<td>' + it.kategori + '</td>' +
          '<td><strong>' + it.stok + '</strong> <small style="color:var(--text-muted);">' + it.satuan + '</small></td>' +
          '<td>' + stBadge + '</td>' +
          '<td>Rp ' + (it.hargaBeli || 0).toLocaleString('id-ID') + '</td>' +
          '<td>Rp ' + (it.nilaiPersediaan || 0).toLocaleString('id-ID') + '</td>' +
          '<td>' +
            '<div style="display:flex;gap:4px;flex-wrap:wrap;">' +
              '<button class="btn btn-secondary btn-sm" style="color:#059669;" onclick="openInventoryAdjustModal(\'' + it.barangId + '\')" title="Catat Stok Masuk / Keluar / Opname">± Stok</button>' +
              poBtn +
              '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openInventoryModal(\'' + it.barangId + '\')">Edit</button>' +
              '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteInventory(\'' + it.barangId + '\', \'' + String(it.namaBarang || '').replace(/'/g, "\\'") + '\')">Hapus</button>' +
            '</div>' +
          '</td>' +
        '</tr>';
      }
      html += '</tbody></table>' +
        buildArteesPaginationHtml({
          key: 'invItems',
          page: invItemSlice.page,
          pageSize: invItemSlice.pageSize,
          totalItems: invItemSlice.totalItems,
          totalPages: invItemSlice.totalPages,
          onChange: function(p, sz) {
            window.invFilterState.itemPage = p;
            window.invFilterState.itemPageSize = sz;
            renderInventoryTablesFromCache();
          }
        });
      box.innerHTML = html;
    }
  }

  var mutBox = document.getElementById('inventoryMutasiBox');
  var mutCount = document.getElementById('invMutasiCountInfo');
  if (mutBox) {
    var hist = (res.mutasiHistory || []).filter(function(h) {
      if (!q) return true;
      var hay = ((h.namaBarang || '') + ' ' + (h.kodeBarang || '') + ' ' + (h.jenis || '') + ' ' + (h.refTransaksi || '') + ' ' + (h.operator || '') + ' ' + (h.catatan || '')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    if (mutCount) mutCount.textContent = hist.length + ' mutasi terbaru';

    if (hist.length === 0) {
      mutBox.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Belum ada riwayat mutasi barang.</p>';
    } else {
      var invMutState = { page: st.mutasiPage || 1, pageSize: st.mutasiPageSize || 25 };
      var invMutSlice = getClientPageSlice(hist, invMutState);
      st.mutasiPage = invMutSlice.page;
      st.mutasiPageSize = invMutSlice.pageSize;

      var canEditInvMutasi = getStagePermissions().canSeeFinance;
      var mHtml = '<table class="data-table"><thead><tr>' +
        '<th>Tanggal</th>' +
        '<th>Barang</th>' +
        '<th>Jenis Mutasi</th>' +
        '<th>Jumlah</th>' +
        '<th>Referensi</th>' +
        '<th>Operator</th>' +
        '<th>Catatan</th>' +
        (canEditInvMutasi ? '<th style="width:120px;">Aksi</th>' : '') +
        '</tr></thead><tbody>';

      for (var m = 0; m < invMutSlice.pageItems.length; m++) {
        var r = invMutSlice.pageItems[m];
        var jmlCol = r.isMasuk ? '#16a34a' : '#dc2626';
        var jmlSign = r.isMasuk ? '+' : '-';
        mHtml += '<tr>' +
          '<td>' + r.tanggal + '</td>' +
          '<td><strong>' + r.namaBarang + '</strong> <small style="color:var(--text-muted);">(' + r.kodeBarang + ')</small></td>' +
          '<td><span class="status-pill" style="background:' + (r.isMasuk ? '#dcfce7;color:#15803d' : '#fee2e2;color:#dc2626') + ';">' + r.jenis + '</span></td>' +
          '<td><strong style="color:' + jmlCol + ';">' + jmlSign + r.jumlah + ' ' + r.satuan + '</strong></td>' +
          '<td>' + r.refTransaksi + '</td>' +
          '<td>' + r.operator + '</td>' +
          '<td style="font-size:12px;color:var(--text-muted);">' + r.catatan + '</td>' +
          (canEditInvMutasi ? buildMutasiActionCellHtml_(r, 'inventory') : '') +
        '</tr>';
      }
      mHtml += '</tbody></table>' +
        buildArteesPaginationHtml({
          key: 'invMutasi',
          page: invMutSlice.page,
          pageSize: invMutSlice.pageSize,
          totalItems: invMutSlice.totalItems,
          totalPages: invMutSlice.totalPages,
          onChange: function(p, sz) {
            window.invFilterState.mutasiPage = p;
            window.invFilterState.mutasiPageSize = sz;
            renderInventoryTablesFromCache();
          }
        });
      mutBox.innerHTML = mHtml;
    }
  }
}

function openInventoryAdjustModal(barangId) {
  var list = window.cachedInventoryList || [];
  var item = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].barangId === barangId) { item = list[i]; break; }
  }
  if (!item) return;

  var content =
    '<div class="modal-card" style="max-width:450px;">' +
      '<div class="modal-header">' +
        '<h3>Penyesuaian Stok / Opname</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin-bottom:14px;">' +
          '<div style="font-size:13px;font-weight:700;">' + item.namaBarang + ' <span style="color:var(--text-muted);font-weight:400;">(' + item.kodeBarang + ')</span></div>' +
          '<div style="font-size:12px;color:var(--text-muted);margin-top:2px;">Stok fisik saat ini: <strong>' + item.stok + ' ' + item.satuan + '</strong></div>' +
        '</div>' +
        '<form onsubmit="handleSaveInventoryAdjust(event, \'' + item.barangId + '\')">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Jenis Penyesuaian *</label>' +
              '<select id="adjTipe" class="select-control" style="width:100%;">' +
                '<option value="Keluar">Stok Keluar (-)</option>' +
                '<option value="Masuk">Stok Masuk (+)</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Jumlah (' + item.satuan + ') *</label>' +
              '<input type="number" id="adjJumlah" class="input-control" style="width:100%;" step="0.1" min="0.1" required placeholder="Contoh: 2">' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan / Alasan *</label>' +
            '<input type="text" id="adjCatatan" class="input-control" style="width:100%;" required placeholder="Contoh: Pemakaian tinta / Stok opname fisik">' +
          '</div>' +
          '<div class="modal-footer" style="padding:16px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveInvAdjust">Simpan Mutasi Stok</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveInventoryAdjust(e, barangId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveInvAdjust');
  var payload = {
    barangId: barangId,
    tipe: document.getElementById('adjTipe').value,
    jumlah: document.getElementById('adjJumlah').value,
    catatan: document.getElementById('adjCatatan').value
  };
  callBackend('apiAdjustInventoryStock', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadInventoryView(document.getElementById('viewContainer'));
  });
}

function buildMutasiActionCellHtml_(r, sourceView) {
  var jenisLow = String(r.jenis || '').toLowerCase();
  var refUp = String(r.refTransaksi || '').trim().toUpperCase();
  var isPo = jenisLow.indexOf('terima po') !== -1 || refUp.indexOf('PO-') === 0;
  if (isPo) {
    return '<td><span style="font-size:11px;color:var(--text-muted);" title="Penerimaan PO dikelola di menu Purchasing & PO">🔒 PO</span></td>';
  }
  var safeId = String(r.mutasiId || '').replace(/'/g, "\\'");
  return '<td><div style="display:flex;gap:4px;">' +
    '<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;color:#2563eb;" title="Edit Mutasi" onclick="openEditInventoryMutasiModal(\'' + safeId + '\', \'' + sourceView + '\')">✏️</button>' +
    '<button type="button" class="btn btn-secondary btn-sm" style="padding:3px 7px;color:#dc2626;" title="Hapus Mutasi & Kembalikan Stok" onclick="handleDeleteInventoryMutasi(\'' + safeId + '\', \'' + sourceView + '\')">🗑️</button>' +
  '</div></td>';
}

function findInventoryMutasiRecord_(mutasiId) {
  var invHist = (window.cachedInventoryDashboard && window.cachedInventoryDashboard.mutasiHistory) || [];
  for (var i = 0; i < invHist.length; i++) {
    if (invHist[i].mutasiId === mutasiId) return invHist[i];
  }
  var cutHist = (window.cachedCuttingData && window.cachedCuttingData.history) || [];
  for (var j = 0; j < cutHist.length; j++) {
    if (cutHist[j].mutasiId === mutasiId) return cutHist[j];
  }
  return null;
}

function openEditInventoryMutasiModal(mutasiId, sourceView) {
  if (!getStagePermissions().canSeeFinance) {
    showToast('Akses ditolak: Hanya Owner dan Admin yang dapat mengedit riwayat mutasi.', 'error');
    return;
  }
  var mut = findInventoryMutasiRecord_(mutasiId);
  if (!mut) {
    showToast('Data mutasi tidak ditemukan.', 'error');
    return;
  }
  var itemsPool = (sourceView === 'cutting' && window.cachedCuttingKainList && window.cachedCuttingKainList.length > 0)
    ? window.cachedCuttingKainList
    : (window.cachedInventoryList || window.cachedCuttingKainList || []);
  var hasCurrentItem = itemsPool.some(function(it) { return it.barangId === mut.barangId; });
  var itemOpts = itemsPool.map(function(it) {
    return '<option value="' + it.barangId + '"' + (it.barangId === mut.barangId ? ' selected' : '') + '>' +
      it.namaBarang + ' (' + (it.kodeBarang || it.barangId) + ' • Stok: ' + it.stok + ' ' + (it.satuan || '') + ')</option>';
  }).join('');
  if (!hasCurrentItem && mut.barangId) {
    itemOpts = '<option value="' + mut.barangId + '" selected>' + (mut.namaBarang || mut.barangId) + ' (' + (mut.kodeBarang || mut.barangId) + ')</option>' + itemOpts;
  }

  var curQty = (mut.jumlah !== undefined ? mut.jumlah : mut.jumlahKg) || 0;
  var curIsMasuk = !!mut.isMasuk;
  var curSatuan = mut.satuan || 'Kg';
  var curTgl = (mut.tanggal && mut.tanggal !== '-') ? mut.tanggal.slice(0, 10) : '';
  var curRef = (mut.refTransaksi && mut.refTransaksi !== '-') ? mut.refTransaksi : '';
  var curCat = (mut.catatan && mut.catatan !== '-') ? mut.catatan : '';

  var content =
    '<div class="modal-card" style="max-width:490px;width:95vw;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">✏️ Edit Riwayat Mutasi Stok</h3>' +
          '<small style="color:var(--text-muted);">Stok barang lama & baru akan dihitung ulang otomatis</small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveEditInventoryMutasi(event, \'' + String(mutasiId).replace(/'/g, "\\'") + '\', \'' + (sourceView || 'inventory') + '\')">' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Barang / Jenis Kain *</label>' +
            '<select id="editMutBarang" class="select-control" style="width:100%;">' + itemOpts + '</select>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Arah Mutasi *</label>' +
              '<select id="editMutArah" class="select-control" style="width:100%;">' +
                '<option value="keluar"' + (!curIsMasuk ? ' selected' : '') + '>Keluar (-)</option>' +
                '<option value="masuk"' + (curIsMasuk ? ' selected' : '') + '>Masuk (+)</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Jumlah (' + curSatuan + ') *</label>' +
              '<input type="number" id="editMutJumlah" class="input-control" style="width:100%;" step="0.01" min="0.01" required value="' + curQty + '">' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Tanggal *</label>' +
              '<input type="date" id="editMutTanggal" class="input-control" style="width:100%;" required value="' + curTgl + '">' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">No. Order / Referensi</label>' +
            '<input type="text" id="editMutRef" class="input-control" style="width:100%;" value="' + String(curRef).replace(/"/g, '&quot;') + '" placeholder="Contoh: ORD-20261202-0281 / Cutting Produksi">' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan</label>' +
            '<input type="text" id="editMutCatatan" class="input-control" style="width:100%;" value="' + String(curCat).replace(/"/g, '&quot;') + '" placeholder="Keterangan mutasi">' +
          '</div>' +
          '<div class="modal-footer" style="padding:14px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveEditMutasi">Simpan Koreksi</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveEditInventoryMutasi(e, mutasiId, sourceView) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveEditMutasi');
  var payload = {
    mutasiId: mutasiId,
    barangId: document.getElementById('editMutBarang').value,
    isMasuk: document.getElementById('editMutArah').value === 'masuk',
    jumlah: document.getElementById('editMutJumlah').value,
    tanggal: document.getElementById('editMutTanggal').value,
    refTransaksi: document.getElementById('editMutRef').value.trim() || '-',
    catatan: document.getElementById('editMutCatatan').value.trim() || '-'
  };
  callBackend('apiUpdateInventoryMutasi', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    if (sourceView === 'cutting') loadCuttingView(document.getElementById('viewContainer'));
    else loadInventoryView(document.getElementById('viewContainer'));
  });
}

function handleDeleteInventoryMutasi(mutasiId, sourceView) {
  if (!getStagePermissions().canSeeFinance) {
    showToast('Akses ditolak: Hanya Owner dan Admin yang dapat menghapus riwayat mutasi.', 'error');
    return;
  }
  var mut = findInventoryMutasiRecord_(mutasiId);
  var qty = mut ? ((mut.jumlah !== undefined ? mut.jumlah : mut.jumlahKg) || 0) : 0;
  var label = mut ? (mut.namaBarang + ' (' + (mut.isMasuk ? '+' : '-') + qty + ' ' + (mut.satuan || 'Kg') + ')') : mutasiId;
  if (!confirm('Hapus riwayat mutasi ' + label + '?\nStok fisik barang di gudang akan otomatis dikembalikan ke keadaan semula.')) return;

  callBackend('apiDeleteInventoryMutasi', mutasiId).then(function(res) {
    showToast(res.message, 'success');
    if (sourceView === 'cutting') loadCuttingView(document.getElementById('viewContainer'));
    else loadInventoryView(document.getElementById('viewContainer'));
  });
}

// ============================================================================
// 5. PURCHASING VIEW
// ============================================================================
window.purchasingFilterState = window.purchasingFilterState || { periode: 'all', statusBayar: 'all', statusTerima: 'all', search: '', page: 1, pageSize: 25 };

function onPurchasingPeriodeChange(val) {
  window.purchasingFilterState.periode = val || 'all';
  window.purchasingFilterState.page = 1;
  loadPurchasingView(document.getElementById('viewContainer'));
}

function onPurchasingFilterChange(key, val) {
  window.purchasingFilterState[key] = val;
  window.purchasingFilterState.page = 1;
  renderPurchasingTableFromCache();
}

function filterPurchasingQuick(key, val) {
  var st = window.purchasingFilterState;
  st[key] = (st[key] === val) ? 'all' : val;
  st.page = 1;
  var elId = key === 'statusBayar' ? 'poStatusBayarFilter' : 'poStatusTerimaFilter';
  var el = document.getElementById(elId);
  if (el) el.value = st[key];
  renderPurchasingTableFromCache();
}

function loadPurchasingView(container, silent) {
  if (!container) return Promise.resolve();
  var st = window.purchasingFilterState || { periode: 'all', statusBayar: 'all', statusTerima: 'all', search: '' };
  var isSilent = !!(silent && document.getElementById('purchasingTableBox'));

  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:12px;">' +
        '<div>' +
          '<h3 style="margin:0;">Purchase Orders (PO) Bahan Baku</h3>' +
          '<p style="margin:4px 0 0;font-size:12px;color:var(--text-muted);">Kelola pembelian supplier, hutang tempo, penerimaan fisik gudang, dan master data supplier.</p>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<select class="select-control" onchange="onPurchasingPeriodeChange(this.value)" style="min-width:135px;">' +
            '<option value="all"' + (st.periode === 'all' ? ' selected' : '') + '>Semua Periode</option>' +
            '<option value="today"' + (st.periode === 'today' ? ' selected' : '') + '>Hari Ini</option>' +
            '<option value="30d"' + (st.periode === '30d' ? ' selected' : '') + '>30 Hari Terakhir</option>' +
            '<option value="90d"' + (st.periode === '90d' ? ' selected' : '') + '>90 Hari Terakhir</option>' +
          '</select>' +
          '<select id="poStatusBayarFilter" class="select-control" onchange="onPurchasingFilterChange(\'statusBayar\', this.value)" style="min-width:130px;">' +
            '<option value="all"' + (st.statusBayar === 'all' ? ' selected' : '') + '>Semua Bayar</option>' +
            '<option value="unpaid"' + (st.statusBayar === 'unpaid' ? ' selected' : '') + '>Belum Lunas</option>' +
            '<option value="Lunas"' + (st.statusBayar === 'Lunas' ? ' selected' : '') + '>Lunas</option>' +
          '</select>' +
          '<select id="poStatusTerimaFilter" class="select-control" onchange="onPurchasingFilterChange(\'statusTerima\', this.value)" style="min-width:140px;">' +
            '<option value="all"' + (st.statusTerima === 'all' ? ' selected' : '') + '>Semua Terima</option>' +
            '<option value="pending"' + (st.statusTerima === 'pending' ? ' selected' : '') + '>Menunggu Barang</option>' +
            '<option value="Lengkap"' + (st.statusTerima === 'Lengkap' ? ' selected' : '') + '>Lengkap</option>' +
          '</select>' +
          '<input type="text" class="input-control" placeholder="Cari No. PO / Supplier..." value="' + (st.search || '').replace(/"/g, '&quot;') + '" oninput="onPurchasingFilterChange(\'search\', this.value)" style="width:175px;">' +
          '<button class="btn btn-secondary" onclick="openSupplierMasterModal()">🏢 Master Supplier</button>' +
          '<button class="btn btn-primary" onclick="openPurchasingModal()">' +
            '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Buat PO Supplier Baru' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div id="purchasingRestockAlertBox"></div>' +
    '<div id="purchasingKpiGrid" class="metrics-grid" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat KPI Purchasing...</div></div>' +
    '</div>' +
    '<div id="purchasingChartsGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px;"></div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="padding-bottom:12px;">' +
        '<h4 style="margin:0;font-size:14px;">🧾 Daftar Purchase Order (PO)</h4>' +
        '<span id="purchasingCountInfo" style="font-size:11px;color:var(--text-muted);"></span>' +
      '</div>' +
      '<div class="table-responsive" id="purchasingTableBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Memuat riwayat PO...</p>' +
      '</div>' +
    '</div>';
  }

  return callBackend('apiGetPurchasingDashboard', { periode: st.periode }).then(function(res) {
    if (!res) return;
    window.cachedPurchasingDashboard = res;
    window.cachedPurchasingList = res.poList || [];
    window.cachedSupplierList = res.suppliers || [];
    renderPurchasingKPIAndCharts(res);
    renderPurchasingTableFromCache();
  });
}

function renderPurchasingKPIAndCharts(res) {
  var k = res.kpi || {};
  var kpiGrid = document.getElementById('purchasingKpiGrid');
  var chartsGrid = document.getElementById('purchasingChartsGrid');
  var alertBox = document.getElementById('purchasingRestockAlertBox');

  if (alertBox) {
    var lows = res.lowStockAlerts || [];
    if (lows.length === 0) {
      alertBox.innerHTML = '';
    } else {
      var lowTags = lows.slice(0, 5).map(function(l) {
        return '<span style="background:#fff;border:1px solid #fed7aa;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:600;color:' + (l.isKritis ? '#dc2626' : '#b45309') + ';">' + l.namaBarang + ': ' + l.stok + ' ' + l.satuan + '</span>';
      }).join(' ');
      alertBox.innerHTML =
        '<div class="content-card" style="margin-bottom:16px;padding:12px 16px;border-left:4px solid #f59e0b;background:linear-gradient(90deg,#fffbeb,#ffffff);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">' +
          '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
            '<strong style="font-size:12px;color:#b45309;">⚠️ Rekomendasi Restock Gudang (' + lows.length + ' item menipis):</strong>' +
            lowTags +
          '</div>' +
          '<button class="btn btn-primary btn-sm" onclick="openPurchasingModal()">+ Buat PO Restock</button>' +
        '</div>';
    }
  }

  if (kpiGrid) {
    var topSup = k.topSupplier;
    kpiGrid.innerHTML =
      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple">🛒</div>' +
          '<span class="badge-trend">' + (k.totalPO || 0) + ' PO</span>' +
        '</div>' +
        '<div class="metric-title">Total Belanja PO</div>' +
        '<div class="metric-value">Rp ' + (k.totalBelanja || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Akumulasi nilai PO periode aktif</div>' +
      '</div>' +

      '<div class="metric-card" onclick="filterPurchasingQuick(\'statusBayar\', \'unpaid\')" style="cursor:pointer;" title="Klik untuk filter PO belum lunas">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box orange">💳</div>' +
          '<span class="badge-trend" style="background:' + ((k.hutangCount || 0) > 0 ? '#fee2e2;color:#dc2626' : '#dcfce7;color:#15803d') + ';">' + (k.hutangCount || 0) + ' PO Tempo</span>' +
        '</div>' +
        '<div class="metric-title">Hutang Supplier (Belum Lunas)</div>' +
        '<div class="metric-value" style="color:' + ((k.hutangNominal || 0) > 0 ? '#dc2626' : '#16a34a') + ';">Rp ' + (k.hutangNominal || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Klik untuk filter tagihan belum lunas</div>' +
      '</div>' +

      '<div class="metric-card" onclick="filterPurchasingQuick(\'statusTerima\', \'pending\')" style="cursor:pointer;" title="Klik untuk filter PO menunggu barang">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box ' + ((k.menungguTerimaCount || 0) > 0 ? 'orange' : 'green') + '">📦</div>' +
          '<span class="badge-trend" style="background:#fef3c7;color:#b45309;">Gudang</span>' +
        '</div>' +
        '<div class="metric-title">Menunggu Penerimaan Barang</div>' +
        '<div class="metric-value">' + (k.menungguTerimaCount || 0) + ' <span style="font-size:14px;font-weight:600;">PO</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Klik untuk cek PO belum diterima fisik</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box green">🏢</div>' +
          '<span class="badge-trend" style="background:#ede9fe;color:#6d28d9;">' + (topSup ? topSup.pct + '%' : '0%') + '</span>' +
        '</div>' +
        '<div class="metric-title">Supplier Terbesar</div>' +
        '<div class="metric-value" style="font-size:18px;line-height:1.3;">' + (topSup ? topSup.nama : 'Belum ada data') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + (topSup ? ('Rp ' + topSup.totalNilai.toLocaleString('id-ID') + ' (' + topSup.count + ' PO)') : 'Belum ada transaksi PO') + '</div>' +
      '</div>';
  }

  if (chartsGrid) {
    // Chart 1: Area-Line Tren Pembelian Bahan Baku
    var trend = res.dailyTrend || [];
    var trendHtml = '';
    if (trend.length === 0) {
      trendHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada riwayat pembelian pada periode ini.</p>';
    } else {
      var w = 480, h = 155, padL = 18, padR = 18, padT = 18, padB = 26;
      var plotW = w - padL - padR, plotH = h - padT - padB;
      var maxVal = 1;
      for (var t = 0; t < trend.length; t++) {
        if (trend[t].nilai > maxVal) maxVal = trend[t].nilai;
      }
      var pts = trend.map(function(tr, idx) {
        var x = trend.length === 1 ? (padL + plotW / 2) : (padL + (idx / (trend.length - 1)) * plotW);
        var y = padT + plotH - ((tr.nilai / maxVal) * plotH);
        return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, label: tr.label, nilai: tr.nilai };
      });
      var linePath = pts.map(function(p, idx) { return (idx === 0 ? 'M ' : 'L ') + p.x + ' ' + p.y; }).join(' ');
      var areaPath = linePath + ' L ' + pts[pts.length - 1].x + ' ' + (padT + plotH) + ' L ' + pts[0].x + ' ' + (padT + plotH) + ' Z';
      var dotsSvg = pts.map(function(p) {
        return '<circle cx="' + p.x + '" cy="' + p.y + '" r="3.5" fill="#7c3aed" stroke="#fff" stroke-width="1.5"><title>' + p.label + ': Rp ' + p.nilai.toLocaleString('id-ID') + '</title></circle>';
      }).join('');
      var step = Math.max(1, Math.ceil(pts.length / 6));
      var xLabels = pts.map(function(p, idx) {
        if (idx % step !== 0 && idx !== pts.length - 1) return '';
        return '<text x="' + p.x + '" y="' + (h - 6) + '" text-anchor="middle" font-size="10" fill="#64748b">' + p.label + '</text>';
      }).join('');

      trendHtml =
        '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
          '<defs><linearGradient id="poAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#6366f1" stop-opacity="0.32"/>' +
            '<stop offset="100%" stop-color="#6366f1" stop-opacity="0.02"/>' +
          '</linearGradient></defs>' +
          '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1"/>' +
          '<path d="' + areaPath + '" fill="url(#poAreaGrad)"/>' +
          '<path d="' + linePath + '" fill="none" stroke="#6366f1" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
          dotsSvg + xLabels +
        '</svg>';
    }

    // Chart 2: Donut Komposisi Belanja per Supplier
    var sups = res.supplierBreakdown || [];
    var totalBel = (res.kpi && res.kpi.totalBelanja) || 0;
    var palette = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6'];
    var supChartHtml = '';
    if (sups.length === 0 || totalBel <= 0) {
      supChartHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada data belanja per supplier.</p>';
    } else {
      var r = 46, cx = 60, cy = 60, circ = 2 * Math.PI * r, offset = 0;
      var segs = sups.slice(0, 6).map(function(s, idx) {
        var dash = (s.totalNilai / totalBel) * circ;
        var col = palette[idx % palette.length];
        var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="transparent" stroke="' + col + '" stroke-width="18" stroke-dasharray="' + dash.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="-' + offset.toFixed(2) + '"><title>' + s.nama + ': Rp ' + s.totalNilai.toLocaleString('id-ID') + ' (' + s.pct + '%)</title></circle>';
        offset += dash;
        return seg;
      }).join('');
      var legHtml = sups.slice(0, 6).map(function(s, idx) {
        var col = palette[idx % palette.length];
        return '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:6px;gap:8px;">' +
          '<span style="display:flex;align-items:center;gap:6px;"><span style="width:10px;height:10px;border-radius:3px;background:' + col + ';display:inline-block;"></span><strong>' + s.nama + '</strong> (' + s.count + ')</span>' +
          '<span style="font-size:11px;color:var(--text-muted);">Rp ' + s.totalNilai.toLocaleString('id-ID') + ' <strong>(' + s.pct + '%)</strong></span>' +
        '</div>';
      }).join('');
      supChartHtml =
        '<div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;">' +
          '<svg width="120" height="120" viewBox="0 0 120 120" style="transform:rotate(-90deg);flex-shrink:0;">' +
            '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="transparent" stroke="#f1f5f9" stroke-width="18"/>' +
            segs +
          '</svg>' +
          '<div style="flex:1;min-width:170px;">' + legHtml + '</div>' +
        '</div>';
    }

    chartsGrid.innerHTML =
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;">📈 Tren Pembelian Bahan Baku (Rp)</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Per Tanggal PO</span>' +
        '</div>' +
        trendHtml +
      '</div>' +
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;">🍩 Komposisi Belanja per Supplier</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Top Supplier</span>' +
        '</div>' +
        supChartHtml +
      '</div>';
  }
}

function renderPurchasingTableFromCache() {
  var res = window.cachedPurchasingDashboard;
  var box = document.getElementById('purchasingTableBox');
  var countInfo = document.getElementById('purchasingCountInfo');
  if (!res || !box) return;

  var st = window.purchasingFilterState || { statusBayar: 'all', statusTerima: 'all', search: '' };
  var q = (st.search || '').toLowerCase().trim();
  var items = (res.poList || []).filter(function(it) {
    if (st.statusBayar === 'unpaid' && it.statusBayar === 'Lunas') return false;
    if (st.statusBayar === 'Lunas' && it.statusBayar !== 'Lunas') return false;
    if (st.statusTerima === 'pending' && it.statusTerima === 'Lengkap') return false;
    if (st.statusTerima === 'Lengkap' && it.statusTerima !== 'Lengkap') return false;
    if (q) {
      var itemNames = (it.items || []).map(function(x) { return x.namaBarang; }).join(' ');
      var hay = ((it.nomorPO || '') + ' ' + (it.supplierNama || '') + ' ' + (it.supplierId || '') + ' ' + itemNames).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });

  if (countInfo) countInfo.textContent = items.length + ' dari ' + (res.poList || []).length + ' PO ditampilkan';

  if (items.length === 0) {
    box.innerHTML = '<p style="padding: 24px; color: var(--text-muted);">Belum ada riwayat PO purchasing yang sesuai.</p>';
    return;
  }

  var poSlice = getClientPageSlice(items, st);

  var html = '<table class="data-table"><thead><tr>' +
    '<th>No. PO</th>' +
    '<th>Tanggal PO</th>' +
    '<th>Supplier</th>' +
    '<th>Rincian Item</th>' +
    '<th>Total Nilai</th>' +
    '<th>Status Bayar</th>' +
    '<th>Penerimaan Fisik</th>' +
    '<th>Aksi</th>' +
    '</tr></thead><tbody>';

  for (var i = 0; i < poSlice.pageItems.length; i++) {
    var it = poSlice.pageItems[i];
    var isOwner = appState.user && appState.user.role === 'OWNER';
    var itemSummary = (it.items && it.items.length > 0)
      ? (it.items[0].namaBarang + (it.items.length > 1 ? ' (+' + (it.items.length - 1) + ' lainnya)' : ''))
      : '<span style="color:var(--text-muted);">-</span>';

    html += '<tr>' +
      '<td class="cell-highlight">' + it.nomorPO + '</td>' +
      '<td>' + it.tanggalPO + '</td>' +
      '<td><strong>' + (it.supplierNama || it.supplierId) + '</strong></td>' +
      '<td style="font-size:12px;">' + itemSummary + '</td>' +
      '<td><strong>Rp ' + (it.totalNilai || 0).toLocaleString('id-ID') + '</strong></td>' +
      '<td>' +
        '<span class="status-pill ' + (it.statusBayar === 'Lunas' ? 'success' : 'neutral') + '">' + it.statusBayar + '</span>' +
        '<div style="font-size:10px;color:var(--text-muted);margin-top:2px;">' + (it.metodeBayar || '-') + '</div>' +
      '</td>' +
      '<td>' +
        '<span class="status-pill ' + (it.statusTerima === 'Lengkap' ? 'success' : 'sublim') + '">' + it.statusTerima + '</span>' +
        (it.statusTerima === 'Lengkap' && it.tanggalTerima ? '<div style="font-size:10px;color:#16a34a;margin-top:2px;">' + it.tanggalTerima + '</div>' : '') +
      '</td>' +
      '<td>' +
        '<div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">' +
          '<button class="btn btn-secondary btn-sm" onclick="openPurchasingDetailModal(\'' + it.poId + '\')">Detail</button>' +
          (it.statusTerima !== 'Lengkap' ? '<button class="btn btn-primary btn-sm" onclick="konfirmasiTerimaBarang(\'' + it.poId + '\', \'' + it.nomorPO + '\')">Terima</button>' : '') +
          (it.statusBayar !== 'Lunas' ? '<button class="btn btn-secondary btn-sm" style="color:#059669;" onclick="handleLunasiPO(\'' + it.poId + '\', \'' + it.nomorPO + '\')">Lunasi</button>' : '') +
          (it.statusTerima !== 'Lengkap' || isOwner
            ? '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openEditPurchasingModal(\'' + it.poId + '\')">Edit</button>' +
              '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeletePurchasing(\'' + it.poId + '\', \'' + it.nomorPO + '\')">Hapus</button>'
            : '') +
        '</div>' +
      '</td>' +
    '</tr>';
  }
  html += '</tbody></table>' +
    buildArteesPaginationHtml({
      key: 'purchasing',
      page: poSlice.page,
      pageSize: poSlice.pageSize,
      totalItems: poSlice.totalItems,
      totalPages: poSlice.totalPages,
      onChange: function(p, sz) {
        window.purchasingFilterState.page = p;
        window.purchasingFilterState.pageSize = sz;
        renderPurchasingTableFromCache();
      }
    });
  box.innerHTML = html;
  if (typeof updatePricelistSimulator === 'function') updatePricelistSimulator();
}

function openPurchasingDetailModal(poId) {
  var list = window.cachedPurchasingList || [];
  var po = null;
  for (var i = 0; i < list.length; i++) {
    if (list[i].poId === poId) { po = list[i]; break; }
  }
  if (!po) return;

  var itemsHtml = (!po.items || po.items.length === 0)
    ? '<p style="font-size:12px;color:var(--text-muted);">Tidak ada rincian item tercatat untuk PO ini.</p>'
    : '<table class="data-table"><thead><tr><th>Barang</th><th>Qty</th><th>Harga Satuan</th><th>Subtotal</th></tr></thead><tbody>' +
      po.items.map(function(x) {
        return '<tr><td><strong>' + x.namaBarang + '</strong></td><td>' + x.jumlah + ' ' + x.satuan + '</td><td>Rp ' + (x.hargaSatuan || 0).toLocaleString('id-ID') + '</td><td><strong>Rp ' + (x.subtotal || 0).toLocaleString('id-ID') + '</strong></td></tr>';
      }).join('') +
      '</tbody></table>';

  var content =
    '<div class="modal-card" style="max-width:600px;">' +
      '<div class="modal-header">' +
        '<h3>Detail Purchase Order: ' + po.nomorPO + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border);margin-bottom:14px;font-size:12px;">' +
          '<div><span style="color:var(--text-muted);">Supplier:</span><br><strong>' + (po.supplierNama || po.supplierId) + '</strong></div>' +
          '<div><span style="color:var(--text-muted);">Tanggal PO:</span><br><strong>' + po.tanggalPO + '</strong></div>' +
          '<div><span style="color:var(--text-muted);">Pembayaran:</span><br><strong>' + po.statusBayar + ' (' + po.metodeBayar + ')</strong></div>' +
          '<div><span style="color:var(--text-muted);">Penerimaan:</span><br><strong>' + po.statusTerima + (po.tanggalTerima ? ' (' + po.tanggalTerima + ')' : '') + '</strong></div>' +
        '</div>' +
        itemsHtml +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">' +
          '<span style="font-size:12px;color:var(--text-muted);">Catatan: ' + (po.catatan || '-') + '</span>' +
          '<strong style="font-size:15px;">Total: Rp ' + (po.totalNilai || 0).toLocaleString('id-ID') + '</strong>' +
        '</div>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleLunasiPO(poId, noPO) {
  if (!confirm('Tandai pembayaran PO ' + noPO + ' sebagai LUNAS?')) return;
  callBackend('apiLunasiPO', poId).then(function(res) {
    showToast(res.message, 'success');
    loadPurchasingView(document.getElementById('viewContainer'));
  });
}

function openSupplierMasterModal() {
  var sups = window.cachedSupplierList || [];
  var listHtml = sups.length === 0
    ? '<p style="font-size:12px;color:var(--text-muted);">Belum ada data supplier tersimpan.</p>'
    : sups.map(function(s) {
        return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;margin-bottom:6px;font-size:12px;">' +
          '<div><strong>' + s.namaToko + '</strong> <small style="color:var(--text-muted);">(' + s.jenisBarang + ')</small><div style="color:var(--text-muted);font-size:11px;">' + s.kontak + ' • ' + s.noWa + '</div></div>' +
          '<span class="status-pill success">' + s.supplierId + '</span>' +
        '</div>';
      }).join('');

  var content =
    '<div class="modal-card" style="max-width:560px;">' +
      '<div class="modal-header">' +
        '<h3>🏢 Master Data Supplier</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="max-height:190px;overflow-y:auto;margin-bottom:14px;">' + listHtml + '</div>' +
        '<form onsubmit="handleSaveSupplier(event)" style="border-top:1px solid var(--border);padding-top:12px;">' +
          '<h4 style="margin:0 0 10px;font-size:13px;">+ Tambah Supplier Baru</h4>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">' +
            '<input type="text" id="supNamaToko" class="input-control" required placeholder="Nama Toko / Supplier *">' +
            '<input type="text" id="supJenisBarang" class="input-control" placeholder="Jenis Barang (mis: Kain, Tinta)">' +
            '<input type="text" id="supKontak" class="input-control" placeholder="Nama PIC / Kontak">' +
            '<input type="text" id="supNoWa" class="input-control" placeholder="No. WhatsApp / Telp">' +
          '</div>' +
          '<input type="text" id="supAlamat" class="input-control" style="width:100%;margin-bottom:10px;" placeholder="Alamat Supplier (Opsional)">' +
          '<div style="display:flex;justify-content:flex-end;gap:8px;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Tutup</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveSupplier">Simpan Supplier</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveSupplier(e) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveSupplier');
  var payload = {
    namaToko: document.getElementById('supNamaToko').value,
    jenisBarang: document.getElementById('supJenisBarang').value,
    kontak: document.getElementById('supKontak').value,
    noWa: document.getElementById('supNoWa').value,
    alamat: document.getElementById('supAlamat').value
  };
  callBackend('apiSaveSupplier', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadPurchasingView(document.getElementById('viewContainer'));
  });
}

// ============================================================================
// 6. KEUANGAN & HPP VIEW (DENGAN STRIP OTOMATIS DATA LABA)
// ============================================================================
window.financeFilterState = window.financeFilterState || { periode: 'all', buku: 'all', jenis: 'all', kategori: 'all', search: '', tab: 'kas', chartMode: 'out', page: 1, pageSize: 25 };

function onFinanceBukuChange(bukuVal) {
  window.financeFilterState.buku = bukuVal || 'all';
  window.financeFilterState.page = 1;
  loadFinanceView(document.getElementById('viewContainer'));
}

function onFinancePeriodeChange(val) {
  window.financeFilterState.periode = val || 'all';
  window.financeFilterState.page = 1;
  loadFinanceView(document.getElementById('viewContainer'));
}

function onFinanceFilterChange(key, val) {
  window.financeFilterState[key] = val;
  window.financeFilterState.page = 1;
  renderFinanceTablesFromCache();
}

function switchFinanceSubTab(tab) {
  window.financeFilterState.tab = tab;
  window.financeFilterState.page = 1;
  renderFinanceTablesFromCache();
}

function switchFinanceChartMode(mode) {
  window.financeFilterState.chartMode = mode;
  if (window.cachedFinanceDashboard) renderFinanceCharts(window.cachedFinanceDashboard);
}

function exportFinanceCsv() {
  var res = window.cachedFinanceDashboard;
  if (!res || !res.arusKasList || res.arusKasList.length === 0) {
    showToast('Tidak ada data transaksi kas untuk diexport.', 'warning');
    return;
  }
  var st = window.financeFilterState || {};
  var bukuMode = st.buku || 'all';
  var bukuLabel = bukuMode === 'pajak' ? 'Buku Pajak (Online)' : (bukuMode === 'nonpajak' ? 'Buku Non-Pajak (Offline & Makloon)' : 'Buku Kas Gabungan');
  var bukuSlug = bukuMode === 'pajak' ? 'Buku_Pajak_Online' : (bukuMode === 'nonpajak' ? 'Buku_NonPajak_Offline_Makloon' : 'Buku_Kas_Gabungan');

  var list = getFilteredFinanceKasList().slice().reverse();
  var totMasuk = 0, totKeluar = 0, runningSaldo = 0;
  var rows = list.map(function(r, idx) {
    var nom = Math.round(parseFloat(r.nominal) || 0);
    var isIn = String(r.jenisArus || '').toLowerCase() === 'pemasukan';
    var masuk = isIn ? nom : 0;
    var keluar = isIn ? 0 : nom;
    totMasuk += masuk;
    totKeluar += keluar;
    runningSaldo += (masuk - keluar);
    return [
      idx + 1,
      r.noTransaksi || '-',
      r.tanggal || '-',
      r.jenisArus || '-',
      r.kategori || '-',
      r.bukuTag || 'umum',
      masuk,
      keluar,
      runningSaldo,
      r.keterangan || '-',
      r.createdBy || '-'
    ];
  });

  downloadProfessionalExcelReport({
    filename: bukuSlug + '_Artees_' + (new Date().toISOString().slice(0, 10)),
    sheetName: 'Buku Kas',
    title: 'LAPORAN BUKU KAS & ARUS KEUANGAN — ARTEES SYSTEM',
    subtitle: bukuLabel + ' • Total Transaksi: ' + rows.length,
    summary: [
      { label: 'Total Pemasukan (Debet)', value: 'Rp ' + totMasuk.toLocaleString('id-ID'), color: '#15803d', bg: '#f0fdf4' },
      { label: 'Total Pengeluaran (Kredit)', value: 'Rp ' + totKeluar.toLocaleString('id-ID'), color: '#dc2626', bg: '#fef2f2' },
      { label: 'Saldo Bersih (Netto)', value: 'Rp ' + (totMasuk - totKeluar).toLocaleString('id-ID'), color: '#1e1b4b', bg: '#eef2ff' }
    ],
    headers: ['No', 'No. Transaksi', 'Tanggal', 'Jenis Arus', 'Kategori Biaya', 'Buku', 'Masuk / Debet (Rp)', 'Keluar / Kredit (Rp)', 'Saldo Berjalan (Rp)', 'Keterangan', 'Dicatat Oleh'],
    colTypes: ['number', 'center', 'center', 'badge', 'text', 'center', 'currency', 'currency', 'currency', 'text', 'text'],
    rows: rows,
    totalRow: ['', 'TOTAL', '', '', '', '', totMasuk, totKeluar, totMasuk - totKeluar, '', '']
  });
}

function getFilteredFinanceKasList() {
  var res = window.cachedFinanceDashboard || {};
  var st = window.financeFilterState || {};
  var q = (st.search || '').toLowerCase().trim();
  return (res.arusKasList || []).filter(function(ak) {
    if (st.jenis && st.jenis !== 'all' && ak.jenisArus !== st.jenis) return false;
    if (st.kategori && st.kategori !== 'all' && ak.kategori !== st.kategori) return false;
    if (q) {
      var hay = ((ak.noTransaksi || '') + ' ' + (ak.kategori || '') + ' ' + (ak.keterangan || '') + ' ' + (ak.createdBy || '')).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
}

function loadFinanceView(container, silent) {
  if (!container) return Promise.resolve();
  var st = window.financeFilterState || { periode: 'all', buku: 'all', jenis: 'all', kategori: 'all', search: '', tab: 'kas', chartMode: 'out' };
  var curBuku = st.buku || 'all';
  var isSilent = !!(silent && document.getElementById('financeArusKasBox'));

  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:12px;">' +
        '<div>' +
          '<h3 style="margin:0;">Keuangan, Arus Kas &amp; Piutang</h3>' +
          '<p style="margin:4px 0 0;font-size:12px;color:var(--text-muted);">Pantau arus kas masuk &amp; keluar, pemisahan Buku Pajak (Online) vs Non-Pajak (Offline &amp; Makloon), serta laba bersih.</p>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px;">' +
            '<button type="button" class="btn btn-sm ' + (curBuku === 'all' ? 'btn-primary' : 'btn-secondary') + '" onclick="onFinanceBukuChange(\'all\')">📊 Gabungan Semua</button>' +
            '<button type="button" class="btn btn-sm ' + (curBuku === 'pajak' ? 'btn-primary' : 'btn-secondary') + '" style="' + (curBuku === 'pajak' ? 'background:#0369a1;border-color:#0369a1;' : 'color:#0369a1;border-color:#bae6fd;background:#f0f9ff;') + '" onclick="onFinanceBukuChange(\'pajak\')">📘 Buku Pajak (Order Online)</button>' +
            '<button type="button" class="btn btn-sm ' + (curBuku === 'nonpajak' ? 'btn-primary' : 'btn-secondary') + '" style="' + (curBuku === 'nonpajak' ? 'background:#c2410c;border-color:#c2410c;' : 'color:#c2410c;border-color:#fed7aa;background:#fff7ed;') + '" onclick="onFinanceBukuChange(\'nonpajak\')">📙 Buku Non-Pajak (Offline &amp; Makloon)</button>' +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<select class="select-control" onchange="onFinancePeriodeChange(this.value)" style="min-width:135px;">' +
            '<option value="all"' + (st.periode === 'all' ? ' selected' : '') + '>Semua Periode</option>' +
            '<option value="today"' + (st.periode === 'today' ? ' selected' : '') + '>Hari Ini</option>' +
            '<option value="7d"' + (st.periode === '7d' ? ' selected' : '') + '>7 Hari Terakhir</option>' +
            '<option value="30d"' + (st.periode === '30d' ? ' selected' : '') + '>30 Hari Terakhir</option>' +
            '<option value="90d"' + (st.periode === '90d' ? ' selected' : '') + '>90 Hari Terakhir</option>' +
          '</select>' +
          '<select id="finJenisFilter" class="select-control" onchange="onFinanceFilterChange(\'jenis\', this.value)" style="min-width:125px;">' +
            '<option value="all"' + (st.jenis === 'all' ? ' selected' : '') + '>Semua Arus</option>' +
            '<option value="Pemasukan"' + (st.jenis === 'Pemasukan' ? ' selected' : '') + '>Pemasukan</option>' +
            '<option value="Pengeluaran"' + (st.jenis === 'Pengeluaran' ? ' selected' : '') + '>Pengeluaran</option>' +
          '</select>' +
          '<select id="finKategoriFilter" class="select-control" onchange="onFinanceFilterChange(\'kategori\', this.value)" style="min-width:145px;">' +
            '<option value="all">Semua Kategori</option>' +
          '</select>' +
          '<input type="text" class="input-control" placeholder="Cari transaksi / pelanggan..." value="' + (st.search || '').replace(/"/g, '&quot;') + '" oninput="onFinanceFilterChange(\'search\', this.value)" style="width:185px;">' +
          '<button class="btn btn-secondary" onclick="exportFinanceCsv()" title="Download rekap CSV">📥 Export CSV</button>' +
          '<button class="btn btn-primary" onclick="openBiayaManualModal()">' +
            '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Catat Pengeluaran / Pemasukan' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div class="metrics-grid" id="financeMetrics" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat data keuangan...</div></div>' +
    '</div>' +
    '<div id="financeChartsGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px;"></div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="padding-bottom:12px;flex-wrap:wrap;gap:10px;">' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
          '<button id="finTabBtnKas" class="btn btn-sm" onclick="switchFinanceSubTab(\'kas\')">📒 Buku Kas Operasional</button>' +
          '<button id="finTabBtnPiutang" class="btn btn-sm" onclick="switchFinanceSubTab(\'piutang\')">🧾 Daftar Piutang Pelanggan</button>' +
        '</div>' +
        '<span id="financeTableCountInfo" style="font-size:11px;color:var(--text-muted);"></span>' +
      '</div>' +
      '<div class="table-responsive" id="financeArusKasBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Memuat riwayat transaksi kas...</p>' +
      '</div>' +
    '</div>';
  }

  return callBackend('apiGetFinanceSummary', { periode: st.periode, buku: curBuku }).then(function(res) {
    if (!res) return;
    window.cachedFinanceDashboard = res;
    window.cachedFinanceList = res.arusKasList || [];

    // Populate category filter dynamically
    var katSel = document.getElementById('finKategoriFilter');
    if (katSel) {
      var seenKat = {};
      (res.arusKasList || []).forEach(function(x) { if (x.kategori) seenKat[x.kategori] = true; });
      katSel.innerHTML = '<option value="all">Semua Kategori</option>' + Object.keys(seenKat).sort().map(function(c) {
        return '<option value="' + c + '"' + (st.kategori === c ? ' selected' : '') + '>' + c + '</option>';
      }).join('');
    }

    var metricsGrid = document.getElementById('financeMetrics');
    if (metricsGrid) {
      var html =
        '<div class="metric-card">' +
          '<div class="metric-card-header">' +
            '<div class="metric-icon-box green">💵</div>' +
            '<span class="badge-trend" style="background:#dcfce7;color:#15803d;">' + (res.pemasukanCount || 0) + ' Trx</span>' +
          '</div>' +
          '<div class="metric-title">Total Pemasukan Riil</div>' +
          '<div class="metric-value" style="color:#16a34a;">Rp ' + (res.totalPemasukan || 0).toLocaleString('id-ID') + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Uang masuk riil periode aktif</div>' +
        '</div>' +

        '<div class="metric-card">' +
          '<div class="metric-card-header">' +
            '<div class="metric-icon-box red">💸</div>' +
            '<span class="badge-trend" style="background:#fee2e2;color:#dc2626;">' + (res.pengeluaranCount || 0) + ' Trx</span>' +
          '</div>' +
          '<div class="metric-title">Total Pengeluaran Riil</div>' +
          '<div class="metric-value" style="color:#dc2626;">Rp ' + (res.totalPengeluaran || 0).toLocaleString('id-ID') + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Biaya operasional &amp; pembelian</div>' +
        '</div>' +

        '<div class="metric-card" onclick="switchFinanceSubTab(\'piutang\')" style="cursor:pointer;" title="Klik untuk lihat daftar piutang pelanggan">' +
          '<div class="metric-card-header">' +
            '<div class="metric-icon-box orange">⏳</div>' +
            '<span class="badge-trend" style="background:#fef3c7;color:#b45309;">' + (res.piutangCount || 0) + ' Order</span>' +
          '</div>' +
          '<div class="metric-title">Piutang Pelanggan</div>' +
          '<div class="metric-value" style="color:#d97706;">Rp ' + (res.piutangPelanggan || 0).toLocaleString('id-ID') + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Klik untuk cek rincian tagihan</div>' +
        '</div>' +

        '<div class="metric-card" onclick="switchTab(\'purchasing\')" style="cursor:pointer;" title="Klik untuk buka Purchasing &amp; lunasi PO">' +
          '<div class="metric-card-header">' +
            '<div class="metric-icon-box orange">🏭</div>' +
            '<span class="badge-trend" style="background:#ffedd5;color:#c2410c;">' + (res.utangSupplierCount || 0) + ' PO</span>' +
          '</div>' +
          '<div class="metric-title">Hutang Supplier (PO)</div>' +
          '<div class="metric-value">Rp ' + (res.utangSupplier || 0).toLocaleString('id-ID') + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Tagihan PO belum lunas</div>' +
        '</div>';

      if (res.isOwner) {
        html +=
          '<div class="metric-card" style="border: 2px solid var(--primary);background:linear-gradient(135deg,#faf5ff,#ffffff);">' +
            '<div class="metric-card-header">' +
              '<div class="metric-icon-box purple">👑</div>' +
              '<span class="badge-trend" style="background:#ede9fe;color:#7c3aed;">Owner Only</span>' +
            '</div>' +
            '<div class="metric-title">Estimasi Laba Bersih (Kas)</div>' +
            '<div class="metric-value" style="color:' + ((res.labaBersih || 0) >= 0 ? 'var(--primary)' : '#dc2626') + ';">Rp ' + (res.labaBersih || 0).toLocaleString('id-ID') + '</div>' +
            '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Laba Kotor Est: Rp ' + (res.labaKotor || 0).toLocaleString('id-ID') + '</div>' +
          '</div>';
      }

      metricsGrid.innerHTML = html;
    }

    renderFinanceCharts(res);
    renderFinanceTablesFromCache();
  });
}

function renderFinanceCharts(res) {
  var chartsGrid = document.getElementById('financeChartsGrid');
  if (!chartsGrid) return;

  // Chart 1: Dual Line Pemasukan vs Pengeluaran
  var trend = res.dailyCashflow || [];
  var trendHtml = '';
  if (trend.length === 0) {
    trendHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada transaksi kas pada periode ini.</p>';
  } else {
    var w = 480, h = 155, padL = 18, padR = 18, padT = 18, padB = 26;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var maxVal = 1;
    for (var i = 0; i < trend.length; i++) {
      if (trend[i].pemasukan > maxVal) maxVal = trend[i].pemasukan;
      if (trend[i].pengeluaran > maxVal) maxVal = trend[i].pengeluaran;
    }
    var inPts = [], outPts = [];
    for (var j = 0; j < trend.length; j++) {
      var x = trend.length === 1 ? (padL + plotW / 2) : (padL + (j / (trend.length - 1)) * plotW);
      var yIn = padT + plotH - ((trend[j].pemasukan / maxVal) * plotH);
      var yOut = padT + plotH - ((trend[j].pengeluaran / maxVal) * plotH);
      inPts.push({ x: Math.round(x * 10) / 10, y: Math.round(yIn * 10) / 10, label: trend[j].label, val: trend[j].pemasukan });
      outPts.push({ x: Math.round(x * 10) / 10, y: Math.round(yOut * 10) / 10, label: trend[j].label, val: trend[j].pengeluaran });
    }
    var inPath = inPts.map(function(p, idx) { return (idx === 0 ? 'M ' : 'L ') + p.x + ' ' + p.y; }).join(' ');
    var outPath = outPts.map(function(p, idx) { return (idx === 0 ? 'M ' : 'L ') + p.x + ' ' + p.y; }).join(' ');
    var inDots = inPts.map(function(p) { return '<circle cx="' + p.x + '" cy="' + p.y + '" r="3.2" fill="#16a34a" stroke="#fff" stroke-width="1.2"><title>' + p.label + ' Masuk: Rp ' + p.val.toLocaleString('id-ID') + '</title></circle>'; }).join('');
    var outDots = outPts.map(function(p) { return '<circle cx="' + p.x + '" cy="' + p.y + '" r="3.2" fill="#dc2626" stroke="#fff" stroke-width="1.2"><title>' + p.label + ' Keluar: Rp ' + p.val.toLocaleString('id-ID') + '</title></circle>'; }).join('');
    var step = Math.max(1, Math.ceil(inPts.length / 6));
    var xLabels = inPts.map(function(p, idx) {
      if (idx % step !== 0 && idx !== inPts.length - 1) return '';
      return '<text x="' + p.x + '" y="' + (h - 6) + '" text-anchor="middle" font-size="10" fill="#64748b">' + p.label + '</text>';
    }).join('');

    trendHtml =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
        '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1"/>' +
        '<path d="' + inPath + '" fill="none" stroke="#16a34a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="' + outPath + '" fill="none" stroke="#dc2626" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round" stroke-linejoin="round"/>' +
        inDots + outDots + xLabels +
      '</svg>';
  }

  // Chart 2: Donut Komposisi Kategori (Pengeluaran / Pemasukan)
  var mode = (window.financeFilterState && window.financeFilterState.chartMode) || 'out';
  var cats = mode === 'in' ? (res.incomeByCategory || []) : (res.expenseByCategory || []);
  var totalCatVal = mode === 'in' ? (res.totalPemasukan || 0) : (res.totalPengeluaran || 0);
  var palette = ['#6366f1', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#8b5cf6'];
  var donutHtml = '';

  if (cats.length === 0 || totalCatVal <= 0) {
    donutHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada data ' + (mode === 'in' ? 'pemasukan' : 'pengeluaran') + ' pada periode ini.</p>';
  } else {
    var r = 46, cx = 60, cy = 60, circ = 2 * Math.PI * r, offset = 0;
    var segs = cats.slice(0, 6).map(function(c, idx) {
      var dash = (c.nominal / totalCatVal) * circ;
      var col = palette[idx % palette.length];
      var seg = '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="transparent" stroke="' + col + '" stroke-width="18" stroke-dasharray="' + dash.toFixed(2) + ' ' + circ.toFixed(2) + '" stroke-dashoffset="-' + offset.toFixed(2) + '"><title>' + c.kategori + ': Rp ' + c.nominal.toLocaleString('id-ID') + ' (' + c.pct + '%)</title></circle>';
      offset += dash;
      return seg;
    }).join('');
    var legHtml = cats.slice(0, 6).map(function(c, idx) {
      var col = palette[idx % palette.length];
      return '<div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;margin-bottom:6px;gap:8px;">' +
        '<span style="display:flex;align-items:center;gap:6px;"><span style="width:10px;height:10px;border-radius:3px;background:' + col + ';display:inline-block;"></span><strong>' + c.kategori + '</strong></span>' +
        '<span style="font-size:11px;color:var(--text-muted);">Rp ' + c.nominal.toLocaleString('id-ID') + ' <strong>(' + c.pct + '%)</strong></span>' +
      '</div>';
    }).join('');
    donutHtml =
      '<div style="display:flex;align-items:center;gap:18px;flex-wrap:wrap;">' +
        '<svg width="120" height="120" viewBox="0 0 120 120" style="transform:rotate(-90deg);flex-shrink:0;">' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="transparent" stroke="#f1f5f9" stroke-width="18"/>' +
          segs +
        '</svg>' +
        '<div style="flex:1;min-width:170px;">' + legHtml + '</div>' +
      '</div>';
  }

  chartsGrid.innerHTML =
    '<div class="content-card" style="padding:16px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
        '<h4 style="margin:0;font-size:14px;">📈 Tren Arus Kas (Masuk vs Keluar)</h4>' +
        '<span style="font-size:11px;"><span style="color:#16a34a;">●</span> Masuk &nbsp; <span style="color:#dc2626;">●</span> Keluar</span>' +
      '</div>' +
      trendHtml +
    '</div>' +
    '<div class="content-card" style="padding:16px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;">' +
        '<h4 style="margin:0;font-size:14px;">🍩 Komposisi Kategori</h4>' +
        '<div style="display:flex;gap:4px;">' +
          '<button class="btn btn-sm ' + (mode === 'out' ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;padding:3px 8px;" onclick="switchFinanceChartMode(\'out\')">Pengeluaran</button>' +
          '<button class="btn btn-sm ' + (mode === 'in' ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;padding:3px 8px;" onclick="switchFinanceChartMode(\'in\')">Pemasukan</button>' +
        '</div>' +
      '</div>' +
      donutHtml +
    '</div>';
}

function renderFinanceTablesFromCache() {
  var res = window.cachedFinanceDashboard;
  var arusBox = document.getElementById('financeArusKasBox');
  var countInfo = document.getElementById('financeTableCountInfo');
  if (!res || !arusBox) return;

  var st = window.financeFilterState || { tab: 'kas', search: '' };
  var btnKas = document.getElementById('finTabBtnKas');
  var btnPiutang = document.getElementById('finTabBtnPiutang');
  if (btnKas) btnKas.className = 'btn btn-sm ' + (st.tab === 'kas' ? 'btn-primary' : 'btn-secondary');
  if (btnPiutang) {
    btnPiutang.className = 'btn btn-sm ' + (st.tab === 'piutang' ? 'btn-primary' : 'btn-secondary');
    btnPiutang.innerHTML = '🧾 Daftar Piutang Pelanggan (' + (res.piutangCount || 0) + ')';
  }

  if (st.tab === 'piutang') {
    var q = (st.search || '').toLowerCase().trim();
    var pList = (res.piutangList || []).filter(function(p) {
      if (!q) return true;
      var hay = ((p.nomorOrder || '') + ' ' + (p.pelanggan || '') + ' ' + (p.tipeOrder || '')).toLowerCase();
      return hay.indexOf(q) !== -1;
    });
    if (countInfo) countInfo.textContent = pList.length + ' order belum lunas';

    if (pList.length === 0) {
      arusBox.innerHTML = '<p style="padding:24px;color:#16a34a;font-weight:600;">✅ Tidak ada piutang pelanggan tertunggak.</p>';
      return;
    }

    var finPSlice = getClientPageSlice(pList, st);
    var pHtml = '<table class="data-table"><thead><tr>' +
      '<th>No. Order</th>' +
      '<th>Tanggal</th>' +
      '<th>Pelanggan</th>' +
      '<th>Total Tagihan</th>' +
      '<th>Sudah Bayar</th>' +
      '<th>Sisa Piutang</th>' +
      '<th>Deadline</th>' +
      '<th>Aksi</th>' +
      '</tr></thead><tbody>';

    for (var i = 0; i < finPSlice.pageItems.length; i++) {
      var p = finPSlice.pageItems[i];
      pHtml += '<tr>' +
        '<td class="cell-highlight">' + p.nomorOrder + ' <small style="color:var(--text-muted);">(' + p.tipeOrder + ')</small></td>' +
        '<td>' + p.tanggalOrder + '</td>' +
        '<td><strong>' + p.pelanggan + '</strong></td>' +
        '<td>Rp ' + (p.totalTagihan || 0).toLocaleString('id-ID') + '</td>' +
        '<td style="color:#16a34a;">Rp ' + (p.totalBayar || 0).toLocaleString('id-ID') + '</td>' +
        '<td><strong style="color:#dc2626;">Rp ' + (p.sisaTagihan || 0).toLocaleString('id-ID') + '</strong></td>' +
        '<td>' + p.deadline + '</td>' +
        '<td>' +
          '<div style="display:flex;gap:4px;">' +
            '<button class="btn btn-secondary btn-sm" onclick="openOrderDetailModal(\'' + p.orderId + '\', \'' + String(p.nomorOrder || '').replace(/'/g, "\\'") + '\')">Detail</button>' +
            '<button class="btn btn-primary btn-sm" onclick="openPaymentModal(\'' + p.orderId + '\', \'' + String(p.nomorOrder || '').replace(/'/g, "\\'") + '\', ' + p.sisaTagihan + ')">Bayar / Cicil</button>' +
          '</div>' +
        '</td>' +
      '</tr>';
    }
    pHtml += '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'financeTable',
        page: finPSlice.page,
        pageSize: finPSlice.pageSize,
        totalItems: finPSlice.totalItems,
        totalPages: finPSlice.totalPages,
        onChange: function(pg, sz) {
          window.financeFilterState.page = pg;
          window.financeFilterState.pageSize = sz;
          renderFinanceTablesFromCache();
        }
      });
    arusBox.innerHTML = pHtml;
    return;
  }

  var list = getFilteredFinanceKasList();
  if (countInfo) countInfo.textContent = list.length + ' transaksi ditampilkan';
  if (list.length === 0) {
    arusBox.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Tidak ada transaksi kas yang sesuai dengan filter.</p>';
    return;
  }

  var finKasSlice = getClientPageSlice(list, st);
  var tHtml = '<table class="data-table"><thead><tr>' +
    '<th>No. Transaksi</th>' +
    '<th>Tanggal</th>' +
    '<th>Jenis Arus</th>' +
    '<th>Kategori Biaya</th>' +
    '<th>Nominal</th>' +
    '<th>Keterangan</th>' +
    '<th>Dicatat Oleh</th>' +
    '<th>Aksi</th>' +
    '</tr></thead><tbody>';

  for (var j = 0; j < finKasSlice.pageItems.length; j++) {
    var ak = finKasSlice.pageItems[j];
    var isMasuk = (ak.jenisArus === 'Pemasukan');
    tHtml += '<tr>' +
      '<td class="cell-highlight">' + ak.noTransaksi + '</td>' +
      '<td>' + ak.tanggal + '</td>' +
      '<td><span class="status-pill ' + (isMasuk ? 'success' : 'qc') + '">' + ak.jenisArus + '</span></td>' +
      '<td>' + ak.kategori + '</td>' +
      '<td><strong style="color:' + (isMasuk ? '#16a34a' : '#dc2626') + ';">' + (isMasuk ? '+' : '-') + 'Rp ' + (ak.nominal || 0).toLocaleString('id-ID') + '</strong></td>' +
      '<td>' + ak.keterangan + '</td>' +
      '<td>' + ak.createdBy + '</td>' +
      '<td>' +
        '<div style="display:flex;gap:4px;">' +
          '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openBiayaManualModal(\'' + (ak.biayaId || '') + '\')">Edit</button>' +
          '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteFinance(\'' + (ak.biayaId || '') + '\', \'' + ak.noTransaksi + '\')">Hapus</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }
  tHtml += '</tbody></table>' +
    buildArteesPaginationHtml({
      key: 'financeTable',
      page: finKasSlice.page,
      pageSize: finKasSlice.pageSize,
      totalItems: finKasSlice.totalItems,
      totalPages: finKasSlice.totalPages,
      onChange: function(pg, sz) {
        window.financeFilterState.page = pg;
        window.financeFilterState.pageSize = sz;
        renderFinanceTablesFromCache();
      }
    });
  arusBox.innerHTML = tHtml;
}

function loadHPPView(container, silent) {
  if (!container) return Promise.resolve();
  var r = (appState.user && appState.user.role ? appState.user.role : '').toUpperCase();
  if (r !== 'OWNER' && r !== 'SUPERADMIN') {
    container.innerHTML = '<div class="content-card"><p style="padding:24px;color:#dc2626;font-weight:600;">Akses ditolak: Modul HPP Rahasia hanya dapat diakses oleh Owner.</p></div>';
    return Promise.resolve();
  }
  var isSilent = !!(silent && document.getElementById('hppTableBox'));
  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:12px;">' +
        '<div>' +
          '<h3 style="margin:0;">Konfigurasi HPP Rahasia Produk (Sinkron Pricelist)</h3>' +
          '<p style="margin:4px 0 0;font-size:12px;color:var(--text-muted);">Daftar model otomatis tersinkron dari 💲 Master Pricelist Jual — Owner cukup isi angka HPP per model.</p>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<button class="btn btn-secondary" onclick="openPricelistModal()">💲 Kelola Pricelist</button>' +
          '<button class="btn btn-primary" onclick="openHPPModal()">' +
            '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Atur HPP Produk' +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div id="hppSummaryGrid" class="metrics-grid" style="margin-bottom:16px;"></div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="padding-bottom:12px;flex-wrap:wrap;gap:10px;">' +
        '<h4 style="margin:0;font-size:14px;">🔒 Daftar Model Produk &amp; Nilai HPP Tunggal</h4>' +
        '<button class="btn btn-primary btn-sm" id="btnSaveAllHPP" onclick="saveAllInlineHPP()">💾 Simpan Semua Perubahan</button>' +
      '</div>' +
      '<div class="table-responsive" id="hppTableBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Menyinkronkan model dari Pricelist &amp; data HPP...</p>' +
      '</div>' +
    '</div>';
  }

  return Promise.all([
    callBackend('apiGetHPP'),
    callBackend('apiGetPricelist', ''),
    callBackend('apiGetMasterModels', '')
  ]).then(function(results) {
    var hppItems = results[0] || [];
    var plRes = results[1] || {};
    var mdlRes = results[2] || [];
    var rules = (plRes && plRes.rules) ? plRes.rules : (window.cachedPricelistRules || []);
    if (rules.length > 0) window.cachedPricelistRules = rules;

    var jahitByModel = {};
    var mdlList = Array.isArray(mdlRes) ? mdlRes : (mdlRes.models || []);
    for (var md = 0; md < mdlList.length; md++) {
      var mn = String(mdlList[md].namaModel || '').trim().toLowerCase();
      if (mn) jahitByModel[mn] = parseFloat(mdlList[md].tarifJahit) || 0;
    }

    window.cachedHPPList = hppItems;

    // Map harga jual min-max per namaModel dari Pricelist
    var modelMeta = {};
    var orderedModels = [];
    for (var i = 0; i < rules.length; i++) {
      var nm = String(rules[i].namaModel || '').trim();
      if (!nm) continue;
      var key = nm.toLowerCase();
      var hrg = parseFloat(rules[i].hargaSatuan) || 0;
      if (!modelMeta[key]) {
        modelMeta[key] = { namaModel: nm, minHarga: hrg, maxHarga: hrg, fromPricelist: true };
        orderedModels.push(key);
      } else {
        if (hrg > 0 && (modelMeta[key].minHarga === 0 || hrg < modelMeta[key].minHarga)) modelMeta[key].minHarga = hrg;
        if (hrg > modelMeta[key].maxHarga) modelMeta[key].maxHarga = hrg;
      }
    }

    // Map HPP tersimpan ke model Pricelist + simpan legacy jika ada model HPP di luar Pricelist
    var hppByKey = {};
    for (var j = 0; j < hppItems.length; j++) {
      var it = hppItems[j];
      var hk = String(it.namaModel || '').trim().toLowerCase();
      if (!hk) continue;
      hppByKey[hk] = it;
      if (!modelMeta[hk]) {
        modelMeta[hk] = { namaModel: it.namaModel, minHarga: 0, maxHarga: 0, fromPricelist: false };
        orderedModels.push(hk);
      }
    }

    var merged = orderedModels.map(function(k) {
      var meta = modelMeta[k];
      var saved = hppByKey[k] || null;
      return {
        namaModel: meta.namaModel,
        minHarga: meta.minHarga,
        maxHarga: meta.maxHarga,
        tarifJahit: jahitByModel[k] || 0,
        fromPricelist: meta.fromPricelist,
        hppId: saved ? saved.hppId : '',
        nilaiHpp: saved ? saved.nilaiHpp : '',
        tanggalBerlaku: saved ? saved.tanggalBerlaku : '-',
        diaturOleh: saved ? saved.diaturOleh : '-',
        catatan: saved ? saved.catatan : ''
      };
    });
    window.cachedMergedHPPRows = merged;

    var configuredCount = merged.filter(function(x) { return Number(x.nilaiHpp) > 0; }).length;
    var unconfiguredCount = merged.length - configuredCount;
    var sumGrid = document.getElementById('hppSummaryGrid');
    if (sumGrid) {
      sumGrid.innerHTML =
        '<div class="metric-card"><div class="metric-title">Total Model (Sinkron Pricelist)</div><div class="metric-value">' + merged.length + ' <span style="font-size:14px;font-weight:600;">Model</span></div></div>' +
        '<div class="metric-card"><div class="metric-title">Sudah Diatur HPP</div><div class="metric-value" style="color:#16a34a;">' + configuredCount + ' <span style="font-size:14px;font-weight:600;">Model</span></div></div>' +
        '<div class="metric-card"><div class="metric-title">Belum Diatur HPP</div><div class="metric-value" style="color:' + (unconfiguredCount > 0 ? '#dc2626' : '#16a34a') + ';">' + unconfiguredCount + ' <span style="font-size:14px;font-weight:600;">Model</span></div></div>';
    }

    var box = document.getElementById('hppTableBox');
    if (!box) return;
    if (merged.length === 0) {
      box.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Belum ada model di Master Pricelist. Tambahkan model di menu 💲 Master Pricelist terlebih dahulu.</p>';
      return;
    }

    var html = '<table class="data-table"><thead><tr>' +
      '<th>Model / Produk</th>' +
      '<th>Harga Jual Pricelist</th>' +
      '<th>HPP Bahan/Sublim (Rp)</th>' +
      '<th>Tarif Jahit + Total Modal</th>' +
      '<th>Diatur / Berlaku</th>' +
      '<th>Catatan Wewenang</th>' +
      '<th>Aksi</th>' +
      '</tr></thead><tbody>';

    for (var idx = 0; idx < merged.length; idx++) {
      var row = merged[idx];
      var isSet = Number(row.nilaiHpp) > 0;
      var totalModal = (isSet ? Number(row.nilaiHpp) : 0) + (row.tarifJahit || 0);
      var priceStr = row.minHarga > 0
        ? (row.minHarga === row.maxHarga ? ('Rp ' + row.minHarga.toLocaleString('id-ID')) : ('Rp ' + row.minHarga.toLocaleString('id-ID') + ' – Rp ' + row.maxHarga.toLocaleString('id-ID')))
        : '<span style="color:var(--text-muted);font-size:11px;">Di luar Pricelist</span>';
      var marginInfo = (isSet && row.minHarga > 0)
        ? ('Est. Margin: <strong style="color:' + (row.minHarga >= totalModal ? '#16a34a' : '#dc2626') + ';">' + Math.round(((row.minHarga - totalModal) / row.minHarga) * 100) + '%</strong>')
        : '';

      html += '<tr>' +
        '<td>' +
          '<div class="cell-highlight">' + row.namaModel + '</div>' +
          '<div style="margin-top:3px;display:flex;gap:4px;flex-wrap:wrap;">' +
            (row.fromPricelist ? '<span class="status-pill sublim" style="font-size:10px;">Sinkron Pricelist</span>' : '<span class="status-pill neutral" style="font-size:10px;">Manual</span>') +
            (isSet ? '<span class="status-pill success" style="font-size:10px;">Teratur</span>' : '<span class="status-pill" style="background:#fee2e2;color:#dc2626;font-size:10px;">Belum Diatur</span>') +
          '</div>' +
        '</td>' +
        '<td style="font-size:12px;">' + priceStr + '<div id="hppMarginHint_' + idx + '" style="font-size:11px;margin-top:2px;">' + marginInfo + '</div></td>' +
        '<td>' +
          '<input type="number" id="hppInlineVal_' + idx + '" class="input-control" min="1" step="500" style="width:135px;font-weight:700;color:var(--primary);" value="' + (isSet ? row.nilaiHpp : '') + '" placeholder="Isi HPP (Rp)" oninput="updateInlineHPPMargin(' + idx + ')">' +
        '</td>' +
        '<td style="font-size:12px;">' +
          '<div>Jahit: <strong>Rp ' + (row.tarifJahit || 0).toLocaleString('id-ID') + '</strong></div>' +
          '<div id="hppTotalModal_' + idx + '" style="font-size:11px;color:var(--text-muted);margin-top:2px;">Total Modal: <strong>Rp ' + totalModal.toLocaleString('id-ID') + '</strong></div>' +
        '</td>' +
        '<td style="font-size:12px;"><strong>' + row.diaturOleh + '</strong><div style="font-size:11px;color:var(--text-muted);">' + row.tanggalBerlaku + '</div></td>' +
        '<td><input type="text" id="hppInlineNote_' + idx + '" class="input-control" style="width:155px;font-size:12px;" value="' + String(row.catatan || '').replace(/"/g, '&quot;') + '" placeholder="Catatan opsional"></td>' +
        '<td>' +
          '<div style="display:flex;gap:4px;">' +
            '<button class="btn btn-primary btn-sm" id="btnSaveHPPInline_' + idx + '" onclick="saveInlineHPP(' + idx + ')">Simpan</button>' +
            (row.hppId ? '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteHPP(\'' + row.hppId + '\', \'' + String(row.namaModel || '').replace(/'/g, "\\'") + '\')">Hapus</button>' : '') +
          '</div>' +
        '</td>' +
      '</tr>';
    }
    html += '</tbody></table>';
    box.innerHTML = html;
  });
}

function updateInlineHPPMargin(idx) {
  var row = (window.cachedMergedHPPRows || [])[idx];
  var valEl = document.getElementById('hppInlineVal_' + idx);
  var hintEl = document.getElementById('hppMarginHint_' + idx);
  var modEl = document.getElementById('hppTotalModal_' + idx);
  if (!row || !valEl) return;
  var hppVal = parseFloat(valEl.value) || 0;
  var totalModal = hppVal + (row.tarifJahit || 0);
  if (modEl) modEl.innerHTML = 'Total Modal: <strong>Rp ' + totalModal.toLocaleString('id-ID') + '</strong>';
  if (!hintEl || row.minHarga <= 0) return;
  if (hppVal <= 0) {
    hintEl.innerHTML = '';
    return;
  }
  var pct = Math.round(((row.minHarga - totalModal) / row.minHarga) * 100);
  hintEl.innerHTML = 'Est. Margin: <strong style="color:' + (pct >= 0 ? '#16a34a' : '#dc2626') + ';">' + pct + '%</strong>';
}

function saveInlineHPP(idx) {
  var row = (window.cachedMergedHPPRows || [])[idx];
  if (!row) return;
  var valEl = document.getElementById('hppInlineVal_' + idx);
  var noteEl = document.getElementById('hppInlineNote_' + idx);
  var btn = document.getElementById('btnSaveHPPInline_' + idx);
  var nilai = parseFloat(valEl ? valEl.value : 0) || 0;
  if (nilai <= 0) {
    showToast('Masukkan nilai HPP lebih besar dari 0 untuk "' + row.namaModel + '".', 'warning');
    return;
  }
  var payload = {
    hppId: row.hppId || undefined,
    namaModel: row.namaModel,
    nilaiHpp: nilai,
    catatan: noteEl ? noteEl.value.trim() : ''
  };
  callBackend('apiSaveHPP', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    loadHPPView(document.getElementById('viewContainer'));
  });
}

function saveAllInlineHPP() {
  var rows = window.cachedMergedHPPRows || [];
  var toSave = [];
  for (var i = 0; i < rows.length; i++) {
    var valEl = document.getElementById('hppInlineVal_' + i);
    var noteEl = document.getElementById('hppInlineNote_' + i);
    var newVal = parseFloat(valEl ? valEl.value : 0) || 0;
    var newNote = noteEl ? noteEl.value.trim() : '';
    var oldVal = parseFloat(rows[i].nilaiHpp || 0) || 0;
    var oldNote = String(rows[i].catatan || '').trim();
    if (newVal > 0 && (newVal !== oldVal || newNote !== oldNote)) {
      toSave.push({
        hppId: rows[i].hppId || undefined,
        namaModel: rows[i].namaModel,
        nilaiHpp: newVal,
        catatan: newNote
      });
    }
  }
  if (toSave.length === 0) {
    showToast('Tidak ada perubahan nilai HPP yang perlu disimpan.', 'info');
    return;
  }
  var btn = document.getElementById('btnSaveAllHPP');
  Promise.all(toSave.map(function(p) { return callBackend('apiSaveHPP', p, btn); })).then(function() {
    showToast(toSave.length + ' konfigurasi HPP berhasil disimpan & disinkronkan!', 'success');
    loadHPPView(document.getElementById('viewContainer'));
  });
}

// ============================================================================
// 7. HRD, PRESENSI (INPUT ADMIN), LEMBUR, KASBON & REKAP KARYAWAN
// ============================================================================
window.hrFilterState = window.hrFilterState || { periode: '30d', employeeId: 'all', status: 'all', search: '', tab: 'absensi', page: 1, pageSize: 25 };

function onHRPeriodeChange(val) {
  window.hrFilterState.periode = val || '30d';
  window.hrFilterState.page = 1;
  loadHRDView(document.getElementById('viewContainer'));
}

function onHRFilterChange(key, val) {
  window.hrFilterState[key] = val;
  window.hrFilterState.page = 1;
  renderHRTablesFromCache();
}

function switchHRSubTab(tab) {
  window.hrFilterState.tab = tab;
  window.hrFilterState.page = 1;
  renderHRTablesFromCache();
}

function exportHRRecapCsv() {
  var res = window.cachedHRDashboard;
  if (!res || !res.employeeRecap || res.employeeRecap.length === 0) {
    showToast('Tidak ada data rekap untuk diexport.', 'warning');
    return;
  }
  var totHadir = 0, totLembur = 0, totUpah = 0, totKasbon = 0;
  var rows = res.employeeRecap.map(function(r, idx) {
    var h = parseFloat(r.hadirCount) || 0;
    var l = parseFloat(r.totalJamLembur) || 0;
    var u = parseFloat(r.totalUpahLembur) || 0;
    var k = parseFloat(r.totalKasbon) || 0;
    totHadir += h; totLembur += l; totUpah += u; totKasbon += k;
    return [idx + 1, r.namaLengkap, r.departemen, h, parseFloat(r.terlambatCount) || 0, parseFloat(r.totalMenitTelat) || 0, parseFloat(r.izinSakitCount) || 0, parseFloat(r.alphaCount) || 0, l, u, k];
  });
  downloadProfessionalExcelReport({
    filename: 'Rekap_HRD_Absensi_' + (new Date().toISOString().slice(0, 10)),
    sheetName: 'Rekap HRD',
    title: 'LAPORAN REKAPITULASI ABSENSI, LEMBUR & KASBON — ARTEES SYSTEM',
    subtitle: 'Total Karyawan: ' + rows.length + ' Orang',
    summary: [
      { label: 'Total Karyawan', value: rows.length + ' Orang' },
      { label: 'Total Kehadiran', value: totHadir.toLocaleString('id-ID') + ' Hari', color: '#15803d', bg: '#f0fdf4' },
      { label: 'Total Upah Lembur', value: 'Rp ' + Math.round(totUpah).toLocaleString('id-ID'), color: '#1e40af', bg: '#eff6ff' },
      { label: 'Total Kasbon Aktif', value: 'Rp ' + Math.round(totKasbon).toLocaleString('id-ID'), color: '#dc2626', bg: '#fef2f2' }
    ],
    headers: ['No', 'Karyawan', 'Departemen', 'Hadir (Hari)', 'Telat (Kali)', 'Total Telat (Mnt)', 'Izin/Sakit', 'Alpha', 'Lembur (Jam)', 'Upah Lembur (Rp)', 'Kasbon Aktif (Rp)'],
    colTypes: ['number', 'text', 'text', 'number', 'number', 'number', 'number', 'number', 'number', 'currency', 'currency'],
    rows: rows,
    totalRow: ['', 'TOTAL', '', totHadir, '', '', '', '', totLembur, Math.round(totUpah), Math.round(totKasbon)]
  });
}

function loadHRDView(container, silent) {
  if (!container) return Promise.resolve();
  var st = window.hrFilterState || { periode: '30d', employeeId: 'all', status: 'all', search: '', tab: 'absensi' };
  var role = (appState.user && appState.user.role ? appState.user.role : '').toUpperCase();
  var isPriv = (role === 'OWNER' || role === 'ADMIN' || role === 'HRD');
  var isSilent = !!(silent && document.getElementById('absensiHistoryBox'));

  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:12px;">' +
        '<div>' +
          '<h3 style="margin:0;">HRD, Presensi &amp; Penggajian Karyawan</h3>' +
          '<p style="margin:4px 0 0;font-size:12px;color:var(--text-muted);">Jadwal Kerja: 08.00 – 17.00 WIB (Toleransi keterlambatan s/d 08.15 WIB) • Input Absensi Harian oleh Admin.</p>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<select class="select-control" onchange="onHRPeriodeChange(this.value)" style="min-width:135px;">' +
            '<option value="today"' + (st.periode === 'today' ? ' selected' : '') + '>Hari Ini</option>' +
            '<option value="7d"' + (st.periode === '7d' ? ' selected' : '') + '>7 Hari Terakhir</option>' +
            '<option value="30d"' + (st.periode === '30d' ? ' selected' : '') + '>30 Hari Terakhir</option>' +
            '<option value="all"' + (st.periode === 'all' ? ' selected' : '') + '>Semua Periode</option>' +
          '</select>' +
          (isPriv
            ? '<select id="hrEmpFilter" class="select-control" onchange="onHRFilterChange(\'employeeId\', this.value)" style="min-width:145px;"><option value="all">Semua Karyawan</option></select>'
            : '') +
          '<select id="hrStatusFilter" class="select-control" onchange="onHRFilterChange(\'status\', this.value)" style="min-width:125px;">' +
            '<option value="all"' + (st.status === 'all' ? ' selected' : '') + '>Semua Status</option>' +
            '<option value="Hadir"' + (st.status === 'Hadir' ? ' selected' : '') + '>Hadir</option>' +
            '<option value="Terlambat"' + (st.status === 'Terlambat' ? ' selected' : '') + '>Terlambat</option>' +
            '<option value="Izin"' + (st.status === 'Izin' ? ' selected' : '') + '>Izin</option>' +
            '<option value="Sakit"' + (st.status === 'Sakit' ? ' selected' : '') + '>Sakit</option>' +
            '<option value="Alpha"' + (st.status === 'Alpha' ? ' selected' : '') + '>Alpha</option>' +
          '</select>' +
          '<input type="text" class="input-control" placeholder="Cari karyawan / catatan..." value="' + (st.search || '').replace(/"/g, '&quot;') + '" oninput="onHRFilterChange(\'search\', this.value)" style="width:170px;">' +
          (isPriv ? '<button class="btn btn-primary" onclick="openAdminAbsensiModal()">📝 Input Absensi Harian</button>' : '') +
          (isPriv ? '<button class="btn btn-secondary" onclick="openLemburModal()">⏰ Catat Lembur</button>' : '') +
          '<button class="btn btn-secondary" onclick="openKasbonModal()">💵 Ajukan Kasbon</button>' +
          (isPriv ? '<button class="btn btn-secondary" onclick="openKaryawanModal()">👥 + Karyawan</button>' : '') +
          (isPriv ? '<button class="btn btn-secondary" onclick="openCicilanModal()">🛍️ + Cicilan</button>' : '') +
          (isPriv ? '<button class="btn btn-secondary" onclick="openSlipGajiModal()">💳 + Slip Gaji</button>' : '') +
        '</div>' +
      '</div>' +
    '</div>' +
    '<div id="hrKpiGrid" class="metrics-grid" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat data HRD...</div></div>' +
    '</div>' +
    '<div id="hrChartsGrid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px;"></div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="padding-bottom:12px;flex-wrap:wrap;gap:10px;">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button id="hrTabBtnAbsensi" class="btn btn-sm" onclick="switchHRSubTab(\'absensi\')">📅 Riwayat Kehadiran</button>' +
          '<button id="hrTabBtnLembur" class="btn btn-sm" onclick="switchHRSubTab(\'lembur\')">⏰ Data Lembur</button>' +
          '<button id="hrTabBtnKasbon" class="btn btn-sm" onclick="switchHRSubTab(\'kasbon\')">💵 Kasbon Karyawan</button>' +
          '<button id="hrTabBtnRekap" class="btn btn-sm" onclick="switchHRSubTab(\'rekap\')">📊 Rekap Periode</button>' +
          (isPriv ? '<button id="hrTabBtnKaryawan" class="btn btn-sm" onclick="switchHRSubTab(\'karyawan\')">👥 Data Karyawan</button>' : '') +
          (isPriv ? '<button id="hrTabBtnCicilan" class="btn btn-sm" onclick="switchHRSubTab(\'cicilan\')">🛍️ Cicilan Barang</button>' : '') +
          (isPriv ? '<button id="hrTabBtnSlip" class="btn btn-sm" onclick="switchHRSubTab(\'slip\')">💳 Slip Gaji</button>' : '') +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
          '<span id="hrTableCountInfo" style="font-size:11px;color:var(--text-muted);"></span>' +
          '<button class="btn btn-secondary btn-sm" onclick="exportHRRecapCsv()">📥 Export Rekap CSV</button>' +
        '</div>' +
      '</div>' +
      '<div class="table-responsive" id="absensiHistoryBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Memuat data HRD...</p>' +
      '</div>' +
    '</div>';
  }

  return callBackend('apiGetHRDashboard', { periode: st.periode }).then(function(res) {
    if (!res) return;
    window.cachedHRDashboard = res;

    var empSel = document.getElementById('hrEmpFilter');
    if (empSel) {
      empSel.innerHTML = '<option value="all">Semua Karyawan</option>' + (res.employees || []).map(function(e) {
        return '<option value="' + e.userId + '"' + (st.employeeId === e.userId ? ' selected' : '') + '>' + e.namaLengkap + ' (' + e.departemen + ')</option>';
      }).join('');
    }

    renderHRKPIAndCharts(res);
    renderHRTablesFromCache();
  });
}

function renderHRKPIAndCharts(res) {
  var k = res.kpi || {};
  var kpiGrid = document.getElementById('hrKpiGrid');
  var chartsGrid = document.getElementById('hrChartsGrid');

  if (kpiGrid) {
    kpiGrid.innerHTML =
      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box green">👥</div>' +
          '<span class="badge-trend" style="background:#dcfce7;color:#15803d;">Hari Ini</span>' +
        '</div>' +
        '<div class="metric-title">Kehadiran Hari Ini</div>' +
        '<div class="metric-value">' + (k.hadirHariIni || 0) + ' <span style="font-size:14px;font-weight:600;">/ ' + (k.totalKaryawan || 0) + ' Orang</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Telat: ' + (k.telatHariIni || 0) + ' • Izin/Sakit: ' + (k.izinHariIni || 0) + '</div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple">🎯</div>' +
          '<span class="badge-trend" style="background:#ede9fe;color:#6d28d9;">Kedisiplinan</span>' +
        '</div>' +
        '<div class="metric-title">Hadir Tepat Waktu</div>' +
        '<div class="metric-value" style="color:' + ((k.disiplinPct || 0) >= 85 ? '#16a34a' : '#d97706') + ';">' + (k.disiplinPct || 0) + '%</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Masuk ≤ 08.15 WIB pada periode aktif</div>' +
      '</div>' +

      '<div class="metric-card" onclick="switchHRSubTab(\'lembur\')" style="cursor:pointer;">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box orange">⏰</div>' +
          '<span class="badge-trend" style="background:#ffedd5;color:#c2410c;">Lembur</span>' +
        '</div>' +
        '<div class="metric-title">Total Jam Lembur</div>' +
        '<div class="metric-value">' + (k.totalJamLembur || 0) + ' <span style="font-size:14px;font-weight:600;">Jam</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Est. Upah: Rp ' + (k.totalNominalLembur || 0).toLocaleString('id-ID') + '</div>' +
      '</div>' +

      '<div class="metric-card" onclick="switchHRSubTab(\'kasbon\')" style="cursor:pointer;" title="Klik untuk kelola kasbon">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box ' + ((k.kasbonPendingCount || 0) > 0 ? 'red' : 'green') + '">💵</div>' +
          '<span class="badge-trend" style="background:' + ((k.kasbonPendingCount || 0) > 0 ? '#fee2e2;color:#dc2626' : '#dcfce7;color:#15803d') + ';">' + (k.kasbonPendingCount || 0) + ' Pending</span>' +
        '</div>' +
        '<div class="metric-title">Kasbon Aktif Karyawan</div>' +
        '<div class="metric-value">Rp ' + (k.kasbonAktifNominal || 0).toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Klik untuk persetujuan &amp; pelunasan</div>' +
      '</div>';
  }

  if (chartsGrid) {
    // Chart 1: Tren Kehadiran Harian
    var trend = res.dailyTrend || [];
    var trendHtml = '';
    if (trend.length === 0) {
      trendHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada data absensi pada periode ini.</p>';
    } else {
      var w = 480, h = 155, padL = 18, padR = 18, padT = 18, padB = 26;
      var plotW = w - padL - padR, plotH = h - padT - padB;
      var maxVal = 1;
      for (var i = 0; i < trend.length; i++) {
        if (trend[i].tepat > maxVal) maxVal = trend[i].tepat;
        if (trend[i].telatOrAbsen > maxVal) maxVal = trend[i].telatOrAbsen;
      }
      var okPts = [], badPts = [];
      for (var j = 0; j < trend.length; j++) {
        var x = trend.length === 1 ? (padL + plotW / 2) : (padL + (j / (trend.length - 1)) * plotW);
        var yOk = padT + plotH - ((trend[j].tepat / maxVal) * plotH);
        var yBad = padT + plotH - ((trend[j].telatOrAbsen / maxVal) * plotH);
        okPts.push({ x: Math.round(x * 10) / 10, y: Math.round(yOk * 10) / 10, label: trend[j].label, val: trend[j].tepat });
        badPts.push({ x: Math.round(x * 10) / 10, y: Math.round(yBad * 10) / 10, label: trend[j].label, val: trend[j].telatOrAbsen });
      }
      var okPath = okPts.map(function(p, idx) { return (idx === 0 ? 'M ' : 'L ') + p.x + ' ' + p.y; }).join(' ');
      var badPath = badPts.map(function(p, idx) { return (idx === 0 ? 'M ' : 'L ') + p.x + ' ' + p.y; }).join(' ');
      var okDots = okPts.map(function(p) { return '<circle cx="' + p.x + '" cy="' + p.y + '" r="3.2" fill="#16a34a" stroke="#fff" stroke-width="1.2"><title>' + p.label + ' Tepat Waktu: ' + p.val + '</title></circle>'; }).join('');
      var badDots = badPts.map(function(p) { return '<circle cx="' + p.x + '" cy="' + p.y + '" r="3.2" fill="#f59e0b" stroke="#fff" stroke-width="1.2"><title>' + p.label + ' Telat/Izin/Alpha: ' + p.val + '</title></circle>'; }).join('');
      var step = Math.max(1, Math.ceil(okPts.length / 6));
      var xLabels = okPts.map(function(p, idx) {
        if (idx % step !== 0 && idx !== okPts.length - 1) return '';
        return '<text x="' + p.x + '" y="' + (h - 6) + '" text-anchor="middle" font-size="10" fill="#64748b">' + p.label + '</text>';
      }).join('');

      trendHtml =
        '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
          '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1"/>' +
          '<path d="' + okPath + '" fill="none" stroke="#16a34a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<path d="' + badPath + '" fill="none" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="4 3" stroke-linecap="round" stroke-linejoin="round"/>' +
          okDots + badDots + xLabels +
        '</svg>';
    }

    // Chart 2: Rekap Kehadiran per Karyawan
    var recap = (res.employeeRecap || []).slice().sort(function(a, b) { return b.hadirCount - a.hadirCount; });
    var maxHadir = recap.length > 0 ? Math.max(1, recap[0].hadirCount || 1) : 1;
    var barHtml = recap.length === 0
      ? '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada data karyawan.</p>'
      : recap.slice(0, 7).map(function(r) {
          var pct = Math.min(100, Math.round((r.hadirCount / maxHadir) * 100));
          return '<div style="margin-bottom:10px;">' +
            '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px;">' +
              '<span><strong>' + r.namaLengkap + '</strong> <small style="color:var(--text-muted);">(' + r.departemen + ')</small></span>' +
              '<span style="font-size:11px;"><strong style="color:#16a34a;">' + r.hadirCount + ' Hadir</strong> • Telat: <strong style="color:#d97706;">' + r.totalMenitTelat + 'm</strong></span>' +
            '</div>' +
            '<div style="height:8px;background:#f1f5f9;border-radius:999px;overflow:hidden;">' +
              '<div style="width:' + pct + '%;height:100%;background:linear-gradient(90deg,#6366f1,#4f46e5);border-radius:999px;"></div>' +
            '</div>' +
          '</div>';
        }).join('');

    chartsGrid.innerHTML =
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;">📈 Tren Kehadiran Harian</h4>' +
          '<span style="font-size:11px;"><span style="color:#16a34a;">●</span> Tepat Waktu &nbsp; <span style="color:#f59e0b;">●</span> Telat/Izin</span>' +
        '</div>' +
        trendHtml +
      '</div>' +
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;">📊 Rekap Kehadiran per Karyawan</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Periode Aktif</span>' +
        '</div>' +
        '<div style="max-height:175px;overflow-y:auto;padding-right:4px;">' + barHtml + '</div>' +
      '</div>';
  }
}

function renderHRTablesFromCache() {
  var res = window.cachedHRDashboard;
  var box = document.getElementById('absensiHistoryBox');
  var countInfo = document.getElementById('hrTableCountInfo');
  if (!res || !box) return;

  var st = window.hrFilterState || { tab: 'absensi', employeeId: 'all', status: 'all', search: '' };
  var q = (st.search || '').toLowerCase().trim();
  ['absensi', 'lembur', 'kasbon', 'rekap', 'karyawan', 'cicilan', 'slip'].forEach(function(t) {
    var b = document.getElementById('hrTabBtn' + t.charAt(0).toUpperCase() + t.slice(1));
    if (b) b.className = 'btn btn-sm ' + (st.tab === t ? 'btn-primary' : 'btn-secondary');
  });

  if (st.tab === 'cicilan' && res.isPrivileged) {
    var cics = (res.cicilanList || []).filter(function(c) {
      if (st.employeeId !== 'all' && c.karyawanId !== st.employeeId) return false;
      if (q && ((c.namaKaryawan || '') + ' ' + (c.namaBarang || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (countInfo) countInfo.textContent = cics.length + ' cicilan barang';
    if (cics.length === 0) {
      box.innerHTML = '<div style="padding:28px;text-align:center;"><p style="color:var(--text-muted);margin-bottom:10px;">Belum ada data cicilan barang karyawan ke Owner.</p><button class="btn btn-primary btn-sm" onclick="openCicilanModal()">+ Catat Cicilan Barang</button></div>';
      return;
    }
    box.innerHTML = '<table class="data-table"><thead><tr><th>Tanggal</th><th>Karyawan</th><th>Nama Barang</th><th>Total Kredit</th><th>Cicilan / Gajian</th><th>Progress</th><th>Sisa Hutang</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
      cics.map(function(c) {
        return '<tr>' +
          '<td>' + c.tanggal + '</td>' +
          '<td><strong>' + c.namaKaryawan + '</strong></td>' +
          '<td><strong>' + c.namaBarang + '</strong><div style="font-size:11px;color:var(--text-muted);">' + (c.catatan || '-') + '</div></td>' +
          '<td>Rp ' + c.hargaTotal.toLocaleString('id-ID') + (c.dpAwal > 0 ? '<div style="font-size:10px;color:var(--text-muted);">DP: Rp ' + c.dpAwal.toLocaleString('id-ID') + '</div>' : '') + '</td>' +
          '<td><strong>Rp ' + c.cicilanPerGajian.toLocaleString('id-ID') + '</strong></td>' +
          '<td><span class="status-pill sublim">Ke-' + c.terbayarKali + ' / ' + c.tenor + '</span></td>' +
          '<td><strong style="color:' + (c.sisaHutang > 0 ? '#dc2626' : '#16a34a') + ';">Rp ' + c.sisaHutang.toLocaleString('id-ID') + '</strong></td>' +
          '<td><span class="status-pill ' + (c.status === 'Lunas' ? 'success' : 'neutral') + '">' + c.status + '</span></td>' +
          '<td><div style="display:flex;gap:4px;flex-wrap:wrap;">' +
            (c.sisaHutang > 0 ? '<button class="btn btn-primary btn-sm" onclick="handleBayarCicilanManual(\'' + c.cicilanId + '\', \'' + String(c.namaBarang || '').replace(/'/g, "\\'") + '\', ' + Math.min(c.cicilanPerGajian, c.sisaHutang) + ')">Bayar</button>' : '') +
            '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openCicilanModal(\'' + c.cicilanId + '\')">Edit</button>' +
            '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteCicilan(\'' + c.cicilanId + '\', \'' + String(c.namaBarang || '').replace(/'/g, "\\'") + '\')">Hapus</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';
    return;
  }

  if (st.tab === 'karyawan' && res.isPrivileged) {
    var krys = (res.allKaryawan || []).filter(function(k) {
      if (q && ((k.namaLengkap || '') + ' ' + (k.bagian || '') + ' ' + (k.siklusGaji || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (countInfo) countInfo.textContent = krys.length + ' karyawan terdaftar';
    if (krys.length === 0) {
      box.innerHTML = '<div style="padding:28px;text-align:center;"><p style="color:var(--text-muted);margin-bottom:10px;">Belum ada data karyawan.</p><button class="btn btn-primary btn-sm" onclick="openKaryawanModal()">+ Tambah Karyawan Baru</button></div>';
      return;
    }
    box.innerHTML = '<table class="data-table"><thead><tr><th>Nama Lengkap</th><th>Bagian</th><th>Gender / Status</th><th>Siklus Gaji</th><th>Gaji Pokok</th><th>Uang Makan / Mg</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
      krys.map(function(k) {
        return '<tr>' +
          '<td><strong>' + k.namaLengkap + '</strong><div style="font-size:11px;color:var(--text-muted);">' + (k.noHp || '-') + '</div></td>' +
          '<td>' + k.bagian + '</td>' +
          '<td style="font-size:12px;">' + k.jenisKelamin + '<div style="font-size:11px;color:var(--text-muted);">' + k.statusKaryawan + '</div></td>' +
          '<td><span class="status-pill sublim">' + k.siklusGaji + '</span></td>' +
          '<td><strong>Rp ' + (k.gajiPokok || 0).toLocaleString('id-ID') + '</strong></td>' +
          '<td>Rp ' + (k.uangMakan || 0).toLocaleString('id-ID') + '</td>' +
          '<td><span class="status-pill ' + (k.statusAktif === 'Aktif' ? 'success' : 'neutral') + '">' + k.statusAktif + '</span></td>' +
          '<td><div style="display:flex;gap:4px;">' +
            '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openKaryawanModal(\'' + k.karyawanId + '\')">Edit</button>' +
            '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteKaryawan(\'' + k.karyawanId + '\', \'' + String(k.namaLengkap || '').replace(/'/g, "\\'") + '\')">Hapus</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';
    return;
  }

  if (st.tab === 'slip' && res.isPrivileged) {
    var slips = (res.slipGajiList || []).filter(function(s) {
      if (st.employeeId !== 'all' && s.karyawanId !== st.employeeId) return false;
      if (q && ((s.namaKaryawan || '') + ' ' + (s.noSlip || '') + ' ' + (s.bagian || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (countInfo) countInfo.textContent = slips.length + ' slip gaji';
    if (slips.length === 0) {
      box.innerHTML = '<div style="padding:28px;text-align:center;"><p style="color:var(--text-muted);margin-bottom:10px;">Belum ada slip gaji tersimpan.</p><button class="btn btn-primary btn-sm" onclick="openSlipGajiModal()">+ Buat Slip Gaji Pertama</button></div>';
      return;
    }
    box.innerHTML = '<table class="data-table"><thead><tr><th>No. Slip</th><th>Karyawan</th><th>Periode &amp; Siklus</th><th>Hari Kerja</th><th>Total Diterima</th><th>Uang Makan</th><th>Total Pendapatan</th><th>Status</th><th>Aksi</th></tr></thead><tbody>' +
      slips.map(function(s) {
        return '<tr>' +
          '<td class="cell-highlight">' + s.noSlip + '</td>' +
          '<td><strong>' + s.namaKaryawan + '</strong><div style="font-size:11px;color:var(--text-muted);">' + s.bagian + '</div></td>' +
          '<td style="font-size:12px;">' + s.tglMulai + ' s/d ' + s.tglSelesai + '<div><span class="status-pill sublim" style="font-size:10px;">' + s.siklusGaji + '</span></div></td>' +
          '<td>' + s.hariKerja + ' Hari</td>' +
          '<td><strong>Rp ' + (s.totalDiterima || 0).toLocaleString('id-ID') + '</strong></td>' +
          '<td>Rp ' + (s.uangMakan || 0).toLocaleString('id-ID') + '</td>' +
          '<td><strong style="color:#0f766e;">Rp ' + (s.totalPendapatan || 0).toLocaleString('id-ID') + '</strong></td>' +
          '<td><span class="status-pill ' + (s.statusBayar === 'Lunas' ? 'success' : 'neutral') + '">' + s.statusBayar + '</span></td>' +
          '<td><div style="display:flex;gap:4px;flex-wrap:wrap;">' +
            '<button class="btn btn-secondary btn-sm" style="color:#0f766e;font-weight:700;" onclick="openSlipGajiPrint(\'' + s.slipId + '\')">🖨️ Cetak</button>' +
            (s.statusBayar !== 'Lunas' ? '<button class="btn btn-primary btn-sm" onclick="handleMarkSlipLunas(\'' + s.slipId + '\', \'' + s.noSlip + '\')">Lunasi</button>' : '') +
            '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openSlipGajiModal(\'' + s.slipId + '\')">Edit</button>' +
            '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteSlipGaji(\'' + s.slipId + '\', \'' + s.noSlip + '\')">Hapus</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';
    return;
  }

  if (st.tab === 'lembur') {
    var lems = (res.lemburList || []).filter(function(l) {
      if (st.employeeId !== 'all' && l.karyawanId !== st.employeeId) return false;
      if (q && ((l.namaKaryawan || '') + ' ' + (l.instruksi || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (countInfo) countInfo.textContent = lems.length + ' catatan lembur';
    if (lems.length === 0) {
      box.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Belum ada catatan lembur pada periode ini.</p>';
      return;
    }
    var lHtml = '<table class="data-table"><thead><tr><th>Tanggal</th><th>Karyawan</th><th>Durasi</th><th>Tarif/Jam</th><th>Total Upah</th><th>Instruksi</th><th>Status</th></tr></thead><tbody>' +
      lems.map(function(l) {
        return '<tr><td>' + l.tanggal + '</td><td><strong>' + l.namaKaryawan + '</strong></td><td>' + l.jumlahJam + ' Jam</td><td>Rp ' + l.tarif.toLocaleString('id-ID') + '</td><td><strong>Rp ' + l.totalNominal.toLocaleString('id-ID') + '</strong></td><td style="font-size:12px;">' + l.instruksi + '</td><td><span class="status-pill ' + (l.statusBayar === 'Dibayar' ? 'success' : 'neutral') + '">' + l.statusBayar + '</span></td></tr>';
      }).join('') + '</tbody></table>';
    box.innerHTML = lHtml;
    return;
  }

  if (st.tab === 'kasbon') {
    var kabs = (res.kasbonList || []).filter(function(k) {
      if (st.employeeId !== 'all' && k.karyawanId !== st.employeeId) return false;
      if (q && ((k.namaKaryawan || '') + ' ' + (k.alasan || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (countInfo) countInfo.textContent = kabs.length + ' pengajuan kasbon';
    if (kabs.length === 0) {
      box.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Belum ada data kasbon karyawan.</p>';
      return;
    }
    var kHtml = '<table class="data-table"><thead><tr><th>Tanggal</th><th>Karyawan</th><th>Nominal</th><th>Alasan</th><th>Persetujuan</th><th>Status Lunas</th><th>Aksi</th></tr></thead><tbody>' +
      kabs.map(function(k) {
        var act = '';
        if (res.isPrivileged) {
          if (k.persetujuan === 'Menunggu') {
            act += '<button class="btn btn-primary btn-sm" onclick="handleProsesKasbon(\'' + k.kasbonId + '\', true)">Setujui</button> ' +
                   '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleProsesKasbon(\'' + k.kasbonId + '\', false)">Tolak</button>';
          } else if (k.persetujuan === 'Disetujui' && k.statusLunas !== 'Lunas') {
            act += '<button class="btn btn-secondary btn-sm" style="color:#059669;" onclick="handleLunasiKasbon(\'' + k.kasbonId + '\')">Lunasi</button>';
          }
        }
        return '<tr><td>' + k.tanggal + '</td><td><strong>' + k.namaKaryawan + '</strong></td><td><strong>Rp ' + k.nominal.toLocaleString('id-ID') + '</strong></td><td style="font-size:12px;">' + k.alasan + '</td><td><span class="status-pill ' + (k.persetujuan === 'Disetujui' ? 'success' : (k.persetujuan === 'Ditolak' ? 'qc' : 'sublim')) + '">' + k.persetujuan + '</span></td><td><span class="status-pill ' + (k.statusLunas === 'Lunas' ? 'success' : 'neutral') + '">' + k.statusLunas + '</span></td><td>' + (act || '-') + '</td></tr>';
      }).join('') + '</tbody></table>';
    box.innerHTML = kHtml;
    return;
  }

  if (st.tab === 'rekap') {
    var recs = (res.employeeRecap || []).filter(function(r) {
      if (st.employeeId !== 'all' && r.karyawanId !== st.employeeId) return false;
      if (q && ((r.namaLengkap || '') + ' ' + (r.departemen || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (countInfo) countInfo.textContent = recs.length + ' karyawan';
    var rHtml = '<table class="data-table"><thead><tr><th>Karyawan</th><th>Dept</th><th>Hadir</th><th>Telat</th><th>Menit Telat</th><th>Izin/Sakit</th><th>Alpha</th><th>Lembur</th><th>Upah Lembur</th><th>Kasbon Aktif</th></tr></thead><tbody>' +
      recs.map(function(r) {
        return '<tr><td><strong>' + r.namaLengkap + '</strong></td><td>' + r.departemen + '</td><td><strong style="color:#16a34a;">' + r.hadirCount + '</strong></td><td>' + r.terlambatCount + '</td><td>' + r.totalMenitTelat + ' m</td><td>' + r.izinSakitCount + '</td><td style="color:' + (r.alphaCount > 0 ? '#dc2626' : 'inherit') + ';">' + r.alphaCount + '</td><td>' + r.totalJamLembur + ' Jam</td><td>Rp ' + r.totalUpahLembur.toLocaleString('id-ID') + '</td><td>Rp ' + r.totalKasbon.toLocaleString('id-ID') + '</td></tr>';
      }).join('') + '</tbody></table>';
    box.innerHTML = rHtml;
    return;
  }

  // Default: Absensi Tab
  var list = (res.absensiList || []).filter(function(it) {
    if (st.employeeId !== 'all' && it.karyawanId !== st.employeeId) return false;
    if (st.status !== 'all' && it.status !== st.status) return false;
    if (q && ((it.namaKaryawan || '') + ' ' + (it.departemen || '') + ' ' + (it.keterangan || '') + ' ' + (it.tanggal || '')).toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
  if (countInfo) countInfo.textContent = list.length + ' catatan absensi';

  if (list.length === 0) {
    box.innerHTML = '<p style="padding:24px;color:var(--text-muted);">Belum ada data kehadiran yang sesuai dengan filter.</p>';
    return;
  }

  var hrSlice = getClientPageSlice(list, st);

  var html = '<table class="data-table"><thead><tr>' +
    '<th>Tanggal</th>' +
    '<th>Karyawan</th>' +
    '<th>Jam Masuk</th>' +
    '<th>Jam Pulang</th>' +
    '<th>Status</th>' +
    '<th>Keterlambatan</th>' +
    '<th>Keterangan</th>' +
    (res.isPrivileged ? '<th>Aksi</th>' : '') +
    '</tr></thead><tbody>';

  for (var i = 0; i < hrSlice.pageItems.length; i++) {
    var it = hrSlice.pageItems[i];
    var pillCls = it.status === 'Hadir' ? 'success' : (it.status === 'Terlambat' || it.status === 'Alpha' ? 'qc' : 'sublim');
    html += '<tr>' +
      '<td class="cell-highlight">' + it.tanggal + '</td>' +
      '<td><strong>' + it.namaKaryawan + '</strong> <small style="color:var(--text-muted);">(' + it.departemen + ')</small></td>' +
      '<td><strong>' + it.jamMasuk + '</strong></td>' +
      '<td>' + (it.jamPulang || '-') + '</td>' +
      '<td><span class="status-pill ' + pillCls + '">' + it.status + '</span></td>' +
      '<td>' + (it.menitTelat > 0 ? (it.menitTelat + ' Menit') : '-') + '</td>' +
      '<td style="font-size:12px;">' + it.keterangan + '</td>' +
      (res.isPrivileged ? '<td><button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteAbsensi(\'' + it.absensiId + '\')">Hapus</button></td>' : '') +
    '</tr>';
  }
  html += '</tbody></table>' +
    buildArteesPaginationHtml({
      key: 'hrAbsensi',
      page: hrSlice.page,
      pageSize: hrSlice.pageSize,
      totalItems: hrSlice.totalItems,
      totalPages: hrSlice.totalPages,
      onChange: function(p, sz) {
        window.hrFilterState.page = p;
        window.hrFilterState.pageSize = sz;
        renderHRTablesFromCache();
      }
    });
  box.innerHTML = html;
  if (typeof updatePricelistSimulator === 'function') updatePricelistSimulator();
}

function openAdminAbsensiModal() {
  var res = window.cachedHRDashboard || {};
  var emps = res.employees || [];
  var todayStr = res.todayStr || new Date().toISOString().slice(0, 10);

  if (emps.length === 0) {
    showToast('Belum ada data karyawan aktif.', 'warning');
    return;
  }

  var rowsHtml = emps.map(function(e, idx) {
    return '<tr>' +
      '<td><strong>' + e.namaLengkap + '</strong><div style="font-size:11px;color:var(--text-muted);">' + e.departemen + '</div><input type="hidden" id="admAbsEmp_' + idx + '" value="' + e.userId + '"></td>' +
      '<td>' +
        '<select id="admAbsSt_' + idx + '" class="select-control" style="font-size:12px;padding:5px 8px;">' +
          '<option value="Hadir">Hadir</option>' +
          '<option value="Terlambat">Terlambat</option>' +
          '<option value="Izin">Izin</option>' +
          '<option value="Sakit">Sakit</option>' +
          '<option value="Alpha">Alpha</option>' +
        '</select>' +
      '</td>' +
      '<td><input type="time" id="admAbsIn_' + idx + '" class="input-control" value="08:00" style="font-size:12px;padding:4px 6px;width:95px;"></td>' +
      '<td><input type="time" id="admAbsOut_' + idx + '" class="input-control" value="17:00" style="font-size:12px;padding:4px 6px;width:95px;"></td>' +
      '<td><input type="text" id="admAbsKet_' + idx + '" class="input-control" placeholder="Catatan opsional" style="font-size:12px;padding:4px 8px;width:140px;"></td>' +
    '</tr>';
  }).join('');

  var content =
    '<div class="modal-card" style="max-width:780px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>📝 Input Absensi Harian Karyawan (Admin)</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveAdminAbsensiBatch(event, ' + emps.length + ')">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<label style="font-size:12px;font-weight:700;">Tanggal Absensi:</label>' +
              '<input type="date" id="admAbsTanggal" class="input-control" value="' + todayStr + '" required>' +
            '</div>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="setAllAdminAbsensiHadir(' + emps.length + ')">✅ Set Semua Hadir (08:00–17:00)</button>' +
          '</div>' +
          '<div class="table-responsive" style="max-height:52vh;overflow-y:auto;">' +
            '<table class="data-table"><thead><tr><th>Karyawan</th><th>Status</th><th>Masuk</th><th>Pulang</th><th>Keterangan</th></tr></thead><tbody>' +
              rowsHtml +
            '</tbody></table>' +
          '</div>' +
          '<div class="modal-footer" style="padding:14px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveAdminAbsensi">Simpan Absensi Semua Karyawan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function setAllAdminAbsensiHadir(count) {
  for (var i = 0; i < count; i++) {
    var st = document.getElementById('admAbsSt_' + i);
    var jIn = document.getElementById('admAbsIn_' + i);
    var jOut = document.getElementById('admAbsOut_' + i);
    if (st) st.value = 'Hadir';
    if (jIn) jIn.value = '08:00';
    if (jOut) jOut.value = '17:00';
  }
}

function handleSaveAdminAbsensiBatch(e, count) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveAdminAbsensi');
  var tanggal = document.getElementById('admAbsTanggal').value;
  var entries = [];
  for (var i = 0; i < count; i++) {
    entries.push({
      karyawanId: document.getElementById('admAbsEmp_' + i).value,
      status: document.getElementById('admAbsSt_' + i).value,
      jamMasuk: document.getElementById('admAbsIn_' + i).value,
      jamPulang: document.getElementById('admAbsOut_' + i).value,
      keterangan: document.getElementById('admAbsKet_' + i).value
    });
  }
  callBackend('apiSaveAdminAbsensiBatch', { tanggal: tanggal, entries: entries }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleDeleteAbsensi(absensiId) {
  if (!confirm('Hapus catatan absensi ini?')) return;
  callBackend('apiDeleteAbsensi', absensiId).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function openKaryawanModal(karyawanId) {
  var list = (window.cachedHRDashboard && window.cachedHRDashboard.allKaryawan) || [];
  var k = karyawanId ? list.find(function(x) { return x.karyawanId === karyawanId; }) : null;
  var html =
    '<div class="modal-card" style="max-width:540px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>' + (k ? ('✏️ Edit Karyawan: ' + k.namaLengkap) : '👥 Tambah Data Karyawan Baru') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveKaryawan(event, \'' + (karyawanId || '') + '\')">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Nama Lengkap *</label><input type="text" id="kryNama" class="input-control" style="width:100%;" required value="' + (k ? String(k.namaLengkap).replace(/"/g, '&quot;') : '') + '" placeholder="Mis: Rahmadita Oktaviani"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Bagian / Jabatan *</label><input type="text" id="kryBagian" class="input-control" style="width:100%;" required value="' + (k ? String(k.bagian).replace(/"/g, '&quot;') : '') + '" placeholder="Mis: Admin 1 / Press / Jahit"></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Jenis Kelamin</label><select id="kryJK" class="select-control" style="width:100%;"><option value="Laki-laki"' + (k && k.jenisKelamin === 'Laki-laki' ? ' selected' : '') + '>Laki-laki</option><option value="Perempuan"' + (k && k.jenisKelamin === 'Perempuan' ? ' selected' : '') + '>Perempuan</option></select></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Status Karyawan</label><select id="kryStatusK" class="select-control" style="width:100%;"><option value="Tetap"' + (k && k.statusKaryawan === 'Tetap' ? ' selected' : '') + '>Tetap</option><option value="Kontrak"' + (k && k.statusKaryawan === 'Kontrak' ? ' selected' : '') + '>Kontrak</option><option value="Harian / Borongan"' + (k && k.statusKaryawan === 'Harian / Borongan' ? ' selected' : '') + '>Harian / Borongan</option></select></div>' +
            '<div><label style="font-size:12px;font-weight:600;">No. HP / WA</label><input type="text" id="kryHp" class="input-control" style="width:100%;" value="' + (k ? String(k.noHp || '').replace(/"/g, '&quot;') : '') + '" placeholder="0812xxxx"></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Siklus Gaji *</label><select id="krySiklus" class="select-control" style="width:100%;"><option value="Bulanan"' + (!k || k.siklusGaji === 'Bulanan' ? ' selected' : '') + '>Bulanan</option><option value="Per 2 Minggu"' + (k && k.siklusGaji === 'Per 2 Minggu' ? ' selected' : '') + '>Per 2 Minggu</option><option value="Mingguan"' + (k && k.siklusGaji === 'Mingguan' ? ' selected' : '') + '>Mingguan</option></select></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Gaji Pokok Default (Rp)</label><input type="number" id="kryGaji" class="input-control" style="width:100%;" min="0" step="10000" value="' + (k ? (k.gajiPokok || 0) : 0) + '"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Uang Makan Default (Rp)</label><input type="number" id="kryMakan" class="input-control" style="width:100%;" min="0" step="5000" value="' + (k ? (k.uangMakan || 0) : 0) + '"></div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Status Aktif</label>' +
            '<select id="kryAktif" class="select-control" style="width:100%;"><option value="Aktif"' + (!k || k.statusAktif === 'Aktif' ? ' selected' : '') + '>Aktif (Muncul di Absensi &amp; Slip Gaji)</option><option value="Nonaktif"' + (k && k.statusAktif === 'Nonaktif' ? ' selected' : '') + '>Nonaktif</option></select>' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveKaryawan">Simpan Karyawan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
}

function handleSaveKaryawan(e, karyawanId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveKaryawan');
  callBackend('apiSaveKaryawan', {
    karyawanId: karyawanId || undefined,
    namaLengkap: document.getElementById('kryNama').value,
    bagian: document.getElementById('kryBagian').value,
    jenisKelamin: document.getElementById('kryJK').value,
    statusKaryawan: document.getElementById('kryStatusK').value,
    noHp: document.getElementById('kryHp').value,
    siklusGaji: document.getElementById('krySiklus').value,
    gajiPokok: document.getElementById('kryGaji').value,
    uangMakan: document.getElementById('kryMakan').value,
    statusAktif: document.getElementById('kryAktif').value
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    window.hrFilterState.tab = 'karyawan';
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleDeleteKaryawan(karyawanId, nama) {
  if (!confirm('Hapus karyawan "' + nama + '"?')) return;
  callBackend('apiDeleteKaryawan', karyawanId).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function openSlipGajiModal(slipId) {
  var res = window.cachedHRDashboard || {};
  var emps = res.employees || [];
  if (emps.length === 0) {
    showToast('Tambahkan data karyawan aktif terlebih dahulu di tab Data Karyawan.', 'warning');
    return;
  }
  var existing = slipId ? (res.slipGajiList || []).find(function(x) { return x.slipId === slipId; }) : null;
  var today = new Date();
  var defEnd = today.toISOString().slice(0, 10);
  var defStart = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);

  var empOpts = emps.map(function(e) {
    var sel = existing && existing.karyawanId === e.karyawanId ? ' selected' : '';
    return '<option value="' + e.karyawanId + '"' + sel + '>' + e.namaLengkap + ' — ' + e.bagian + ' (' + e.siklusGaji + ')</option>';
  }).join('');

  var html =
    '<div class="modal-card" style="max-width:700px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>' + (existing ? ('✏️ Edit Slip Gaji: ' + existing.noSlip) : '💳 Buat Slip Gaji Karyawan') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveSlipGaji(event, \'' + (slipId || '') + '\')">' +
          '<div style="display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Pilih Karyawan *</label><select id="slpEmpId" class="select-control" style="width:100%;" onchange="onSlipEmployeeChange()">' + empOpts + '</select></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Tanggal Mulai *</label><input type="date" id="slpMulai" class="input-control" style="width:100%;" value="' + (existing ? existing.tglMulai : defStart) + '" required></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Tanggal Selesai *</label><input type="date" id="slpSelesai" class="input-control" style="width:100%;" value="' + (existing ? existing.tglSelesai : defEnd) + '" required></div>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;background:#f8fafc;padding:8px 10px;border-radius:8px;border:1px solid var(--border);">' +
            '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">' +
              '<span style="font-size:11px;font-weight:700;color:var(--text-muted);">Set Periode Cepat:</span>' +
              '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;padding:3px 8px;" onclick="setSlipQuickPeriod(\'Bulanan\')">📅 Bulanan</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;padding:3px 8px;" onclick="setSlipQuickPeriod(\'Per 2 Minggu\')">📆 Per 2 Minggu (14 Hari)</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;padding:3px 8px;" onclick="setSlipQuickPeriod(\'Mingguan\')">🗓️ Mingguan (7 Hari)</button>' +
            '</div>' +
            '<button type="button" class="btn btn-primary btn-sm" style="font-size:11px;" onclick="refreshSlipGajiPrefill()">🔄 Tarik Absen &amp; Lembur</button>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:12px;">' +
            '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:12px;">' +
              '<div style="font-size:12px;font-weight:800;color:#15803d;margin-bottom:8px;">➕ PENDAPATAN</div>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">' +
                '<div><label style="font-size:11px;font-weight:600;">Hari Kerja</label><input type="number" id="slpHariKerja" class="input-control" style="width:100%;" step="0.5" value="' + (existing ? existing.hariKerja : 26) + '"></div>' +
                '<div><label style="font-size:11px;font-weight:600;">Siklus Gaji</label><select id="slpSiklus" class="select-control" style="width:100%;"><option value="Bulanan"' + (existing && existing.siklusGaji === 'Bulanan' ? ' selected' : '') + '>Bulanan</option><option value="Per 2 Minggu"' + (existing && existing.siklusGaji === 'Per 2 Minggu' ? ' selected' : '') + '>Per 2 Minggu</option><option value="Mingguan"' + (existing && existing.siklusGaji === 'Mingguan' ? ' selected' : '') + '>Mingguan</option></select></div>' +
              '</div>' +
              '<div style="margin-bottom:8px;"><label style="font-size:11px;font-weight:600;">Gaji Pokok (Rp) *</label><input type="number" id="slpGajiPokok" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.gajiPokok : 0) + '" oninput="recalcSlipGajiPreview()" required></div>' +
              '<div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin-bottom:8px;">' +
                '<div><label style="font-size:11px;font-weight:600;">Jam Lembur</label><input type="number" id="slpJamLembur" class="input-control" style="width:100%;" step="0.5" min="0" value="' + (existing ? existing.jamLembur : 0) + '"></div>' +
                '<div><label style="font-size:11px;font-weight:600;">Nominal Lembur (Rp)</label><input type="number" id="slpNomLembur" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.nominalLembur : 0) + '" oninput="recalcSlipGajiPreview()"></div>' +
              '</div>' +
              '<div><label style="font-size:11px;font-weight:600;">Bonus / Tunjangan Lain (Rp)</label><input type="number" id="slpBonus" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.bonus : 0) + '" oninput="recalcSlipGajiPreview()"></div>' +
            '</div>' +
            '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px;">' +
              '<div style="font-size:12px;font-weight:800;color:#dc2626;margin-bottom:8px;">➖ POTONGAN</div>' +
              '<div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px;margin-bottom:8px;">' +
                '<div><label style="font-size:11px;font-weight:600;">Izin / Alpha (Hr)</label><input type="number" id="slpHariIzin" class="input-control" style="width:100%;" step="0.5" min="0" value="' + (existing ? existing.hariIzin : 0) + '"></div>' +
                '<div><label style="font-size:11px;font-weight:600;">Potongan Izin (Rp)</label><input type="number" id="slpPotIzin" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.potIzin : 0) + '" oninput="recalcSlipGajiPreview()"></div>' +
              '</div>' +
              '<div style="margin-bottom:8px;"><label style="font-size:11px;font-weight:600;">Potongan Kasbon (Rp)</label><input type="number" id="slpPotKasbon" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.potKasbon : 0) + '" oninput="recalcSlipGajiPreview()"></div>' +
              '<div style="margin-bottom:8px;"><label style="font-size:11px;font-weight:600;">Potongan Cicilan Barang (Rp)</label><input type="number" id="slpPotCicilan" class="input-control" style="width:100%;" min="0" value="' + (existing ? (existing.potCicilan || 0) : 0) + '" oninput="recalcSlipGajiPreview()"><div id="slpCicilanHint" style="font-size:10px;color:#0f766e;margin-top:2px;"></div></div>' +
              '<div><label style="font-size:11px;font-weight:600;">Potongan Lainnya (Rp)</label><input type="number" id="slpPotLain" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.potLain : 0) + '" oninput="recalcSlipGajiPreview()"></div>' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;background:#f8fafc;padding:10px 12px;border-radius:10px;border:1px solid var(--border);margin-bottom:10px;align-items:center;">' +
            '<div><label style="font-size:11px;font-weight:600;">Uang Makan (Dibayar Mingguan)</label><input type="number" id="slpUangMakan" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.uangMakan : 0) + '" oninput="recalcSlipGajiPreview()"></div>' +
            '<div><div style="font-size:11px;color:var(--text-muted);">Total Diterima (Take Home Pay)</div><div id="slpPrevDiterima" style="font-size:16px;font-weight:800;color:#0f172a;">Rp 0</div></div>' +
            '<div><div style="font-size:11px;color:var(--text-muted);">Total Pendapatan Keseluruhan</div><div id="slpPrevTotal" style="font-size:16px;font-weight:800;color:#0f766e;">Rp 0</div></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1.6fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Status Pembayaran</label><select id="slpStatusBayar" class="select-control" style="width:100%;"><option value="Draft"' + (existing && existing.statusBayar === 'Draft' ? ' selected' : '') + '>Draft / Belum Lunas</option><option value="Lunas"' + (!existing || existing.statusBayar === 'Lunas' ? ' selected' : '') + '>Lunas</option></select></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Catatan</label><input type="text" id="slpCatatan" class="input-control" style="width:100%;" value="' + (existing ? String(existing.catatan || '').replace(/"/g, '&quot;') : '') + '" placeholder="Catatan opsional"></div>' +
          '</div>' +
          (!existing ? '<label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;margin-bottom:8px;"><input type="checkbox" id="slpCatatKas"> Catat otomatis ke Pengeluaran Kas Finance jika status LUNAS</label>' : '') +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveSlipGaji">Simpan Slip Gaji</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
  if (!existing) {
    onSlipEmployeeChange();
  } else {
    recalcSlipGajiPreview();
  }
}

function onSlipEmployeeChange() {
  var empId = document.getElementById('slpEmpId') ? document.getElementById('slpEmpId').value : '';
  var emps = (window.cachedHRDashboard && window.cachedHRDashboard.employees) || [];
  var emp = emps.find(function(x) { return x.karyawanId === empId; });
  if (emp) {
    if (document.getElementById('slpSiklus')) document.getElementById('slpSiklus').value = emp.siklusGaji || 'Bulanan';
    if (document.getElementById('slpGajiPokok')) document.getElementById('slpGajiPokok').value = emp.gajiPokok || 0;
    if (document.getElementById('slpUangMakan')) document.getElementById('slpUangMakan').value = emp.uangMakan || 0;
    setSlipQuickPeriod(emp.siklusGaji || 'Bulanan', true);
  }
  refreshSlipGajiPrefill();
}

function setSlipQuickPeriod(mode, skipFetch) {
  var endD = new Date();
  var startD = new Date();
  if (mode === 'Per 2 Minggu') {
    startD = new Date(endD.getTime() - 13 * 86400000);
  } else if (mode === 'Mingguan') {
    startD = new Date(endD.getTime() - 6 * 86400000);
  } else {
    startD = new Date(endD.getFullYear(), endD.getMonth(), 1);
  }
  if (document.getElementById('slpMulai')) document.getElementById('slpMulai').value = startD.toISOString().slice(0, 10);
  if (document.getElementById('slpSelesai')) document.getElementById('slpSelesai').value = endD.toISOString().slice(0, 10);
  if (document.getElementById('slpSiklus')) document.getElementById('slpSiklus').value = mode;
  if (!skipFetch) refreshSlipGajiPrefill();
}

function refreshSlipGajiPrefill() {
  var empId = document.getElementById('slpEmpId') ? document.getElementById('slpEmpId').value : '';
  var m = document.getElementById('slpMulai') ? document.getElementById('slpMulai').value : '';
  var s = document.getElementById('slpSelesai') ? document.getElementById('slpSelesai').value : '';
  if (!empId) return;
  callBackend('apiGetSlipGajiPrefill', empId, m, s).then(function(p) {
    if (!p) return;
    if (document.getElementById('slpHariKerja') && p.hariKerja > 0) document.getElementById('slpHariKerja').value = p.hariKerja;
    if (document.getElementById('slpHariIzin')) document.getElementById('slpHariIzin').value = p.hariIzin || 0;
    if (document.getElementById('slpJamLembur')) document.getElementById('slpJamLembur').value = p.jamLembur || 0;
    if (document.getElementById('slpNomLembur')) document.getElementById('slpNomLembur').value = p.nominalLembur || 0;
    if (document.getElementById('slpPotKasbon')) document.getElementById('slpPotKasbon').value = p.kasbonAktif || 0;
    if (document.getElementById('slpPotCicilan')) document.getElementById('slpPotCicilan').value = p.cicilanAktif || 0;
    if (document.getElementById('slpCicilanHint')) document.getElementById('slpCicilanHint').textContent = p.cicilanInfo ? ('Aktif: ' + p.cicilanInfo) : '';
    recalcSlipGajiPreview();
  });
}

function recalcSlipGajiPreview() {
  function v(id) { return parseFloat(document.getElementById(id) ? document.getElementById(id).value : 0) || 0; }
  var masuk = v('slpGajiPokok') + v('slpNomLembur') + v('slpBonus');
  var potong = v('slpPotIzin') + v('slpPotKasbon') + v('slpPotCicilan') + v('slpPotLain');
  var diterima = Math.round(masuk - potong);
  var total = Math.round(diterima + v('slpUangMakan'));
  if (document.getElementById('slpPrevDiterima')) document.getElementById('slpPrevDiterima').textContent = 'Rp ' + diterima.toLocaleString('id-ID');
  if (document.getElementById('slpPrevTotal')) document.getElementById('slpPrevTotal').textContent = 'Rp ' + total.toLocaleString('id-ID');
}

function handleSaveSlipGaji(e, slipId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveSlipGaji');
  var empId = document.getElementById('slpEmpId').value;
  var emps = (window.cachedHRDashboard && window.cachedHRDashboard.employees) || [];
  var emp = emps.find(function(x) { return x.karyawanId === empId; }) || {};
  var payload = {
    slipId: slipId || undefined,
    karyawanId: empId,
    namaKaryawan: emp.namaLengkap || empId,
    bagian: emp.bagian || emp.departemen || '-',
    jenisKelamin: emp.jenisKelamin || '-',
    statusKaryawan: emp.statusKaryawan || 'Tetap',
    siklusGaji: document.getElementById('slpSiklus').value,
    tglMulai: document.getElementById('slpMulai').value,
    tglSelesai: document.getElementById('slpSelesai').value,
    hariKerja: document.getElementById('slpHariKerja').value,
    gajiPokok: document.getElementById('slpGajiPokok').value,
    jamLembur: document.getElementById('slpJamLembur').value,
    nominalLembur: document.getElementById('slpNomLembur').value,
    bonus: document.getElementById('slpBonus').value,
    hariIzin: document.getElementById('slpHariIzin').value,
    potIzin: document.getElementById('slpPotIzin').value,
    potKasbon: document.getElementById('slpPotKasbon').value,
    potCicilan: document.getElementById('slpPotCicilan').value,
    potLain: document.getElementById('slpPotLain').value,
    uangMakan: document.getElementById('slpUangMakan').value,
    statusBayar: document.getElementById('slpStatusBayar').value,
    catatan: document.getElementById('slpCatatan').value,
    catatKas: document.getElementById('slpCatatKas') ? document.getElementById('slpCatatKas').checked : false
  };
  callBackend('apiSaveSlipGaji', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    window.hrFilterState.tab = 'slip';
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleMarkSlipLunas(slipId, noSlip) {
  var catat = confirm('Tandai Slip Gaji ' + noSlip + ' sebagai LUNAS?\nKlik OK untuk konfirmasi lunas.');
  if (!catat) return;
  callBackend('apiMarkSlipGajiLunas', slipId, true).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleDeleteSlipGaji(slipId, noSlip) {
  if (!confirm('Hapus Slip Gaji ' + noSlip + '?')) return;
  callBackend('apiDeleteSlipGaji', slipId).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function openSlipGajiPrint(slipId) {
  var s = ((window.cachedHRDashboard && window.cachedHRDashboard.slipGajiList) || []).find(function(x) { return x.slipId === slipId; });
  if (!s) return;
  var brandName = (window.cachedAppSettings && window.cachedAppSettings.namaUsaha) || 'ARTEES PRINTING SUBLIME';
  var brandLogoSrc = (window.cachedAppSettings && window.cachedAppSettings.logoUrl) ? window.cachedAppSettings.logoUrl : ARTEES_SJ_LOGO_URI;
  var brandLogo = '<img src="' + brandLogoSrc + '" style="height:46px;width:46px;object-fit:contain;border-radius:50%;background:#000;display:block;">';
  var isLunas = s.statusBayar === 'Lunas';

  var html =
    '<div class="modal-card" style="max-width:760px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>🖨️ Preview Slip Gaji Profesional</h3>' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
          '<button class="btn btn-primary btn-sm" onclick="printSlipGajiPopup()">🖨️ Cetak / Simpan PDF</button>' +
          '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="modal-body" style="background:#f1f5f9;padding:18px;">' +
        '<div id="slipGajiPrintArea" style="background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,0.08);font-family:Inter,system-ui,sans-serif;color:#0f172a;">' +
          '<div style="background:linear-gradient(135deg,#0f172a,#1e1b4b);color:#fff;padding:22px 26px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">' +
            '<div style="display:flex;align-items:center;gap:12px;">' +
              brandLogo +
              '<div><div style="font-size:17px;font-weight:800;letter-spacing:0.5px;">' + brandName + '</div><div style="font-size:11px;color:#cbd5e1;">SLIP GAJI KARYAWAN • ' + s.noSlip + '</div></div>' +
            '</div>' +
            '<div style="text-align:right;">' +
              '<span style="display:inline-block;background:#dc2626;color:#fff;font-size:10px;font-weight:800;padding:4px 10px;border-radius:6px;letter-spacing:1px;">RAHASIA / CONFIDENTIAL</span>' +
              '<div style="font-size:11px;color:#cbd5e1;margin-top:4px;">Siklus: <strong>' + s.siklusGaji + '</strong></div>' +
            '</div>' +
          '</div>' +
          '<div style="padding:22px 26px;">' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;background:#f8fafc;padding:14px 16px;border-radius:10px;border:1px solid #e2e8f0;margin-bottom:18px;font-size:12px;">' +
              '<div><div style="color:#64748b;">Nama Karyawan:</div><strong style="font-size:14px;">' + s.namaKaryawan + '</strong><div style="color:#475569;margin-top:4px;">Bagian: <strong>' + s.bagian + '</strong></div></div>' +
              '<div style="text-align:right;"><div style="color:#64748b;">Periode Penggajian:</div><strong>' + s.tglMulai + ' s/d ' + s.tglSelesai + '</strong><div style="color:#475569;margin-top:4px;">' + s.jenisKelamin + ' • ' + s.statusKaryawan + ' • Hari Kerja: <strong>' + s.hariKerja + ' Hari</strong></div></div>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:18px;">' +
              '<div style="border:1px solid #bbf7d0;border-radius:10px;overflow:hidden;">' +
                '<div style="background:#dcfce7;color:#15803d;font-size:11px;font-weight:800;padding:8px 12px;letter-spacing:0.5px;">PENDAPATAN (+)</div>' +
                '<div style="padding:10px 12px;font-size:12px;">' +
                  '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #e2e8f0;"><span>Gaji Pokok</span><strong>Rp ' + s.gajiPokok.toLocaleString('id-ID') + '</strong></div>' +
                  '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #e2e8f0;"><span>Lembur (' + s.jamLembur + ' Jam)</span><strong>Rp ' + s.nominalLembur.toLocaleString('id-ID') + '</strong></div>' +
                  '<div style="display:flex;justify-content:space-between;padding:5px 0;"><span>Bonus / Tunjangan</span><strong>Rp ' + s.bonus.toLocaleString('id-ID') + '</strong></div>' +
                '</div>' +
              '</div>' +
              '<div style="border:1px solid #fecaca;border-radius:10px;overflow:hidden;">' +
                '<div style="background:#fee2e2;color:#dc2626;font-size:11px;font-weight:800;padding:8px 12px;letter-spacing:0.5px;">POTONGAN (-)</div>' +
                '<div style="padding:10px 12px;font-size:12px;">' +
                  '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #e2e8f0;"><span>Izin / Alpha (' + s.hariIzin + ' Hr)</span><strong style="color:#dc2626;">- Rp ' + s.potIzin.toLocaleString('id-ID') + '</strong></div>' +
                  '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #e2e8f0;"><span>Kasbon</span><strong style="color:#dc2626;">- Rp ' + s.potKasbon.toLocaleString('id-ID') + '</strong></div>' +
                  '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #e2e8f0;"><span>Cicilan Barang</span><strong style="color:#dc2626;">- Rp ' + (s.potCicilan || 0).toLocaleString('id-ID') + '</strong></div>' +
                  '<div style="display:flex;justify-content:space-between;padding:5px 0;"><span>Potongan Lain</span><strong style="color:#dc2626;">- Rp ' + s.potLain.toLocaleString('id-ID') + '</strong></div>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px 18px;margin-bottom:18px;">' +
              '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px;"><span>Total Gaji Diterima (Take Home Pay)</span><strong>Rp ' + s.totalDiterima.toLocaleString('id-ID') + '</strong></div>' +
              '<div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px;color:#475569;"><span>Uang Makan (Sudah Dibayar Perminggu)</span><strong>Rp ' + s.uangMakan.toLocaleString('id-ID') + '</strong></div>' +
              '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:2px solid #0f172a;">' +
                '<span style="font-size:15px;font-weight:900;">TOTAL PENDAPATAN KESELURUHAN</span>' +
                '<div style="display:flex;align-items:center;gap:10px;">' +
                  '<span style="font-size:18px;font-weight:900;color:#0f766e;">Rp ' + s.totalPendapatan.toLocaleString('id-ID') + '</span>' +
                  '<span style="background:' + (isLunas ? '#dcfce7;color:#15803d' : '#fef3c7;color:#b45309') + ';font-size:11px;font-weight:800;padding:4px 12px;border-radius:999px;">' + (isLunas ? 'LUNAS' : 'DRAFT') + '</span>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div style="display:flex;justify-content:space-between;font-size:11px;color:#64748b;padding-top:10px;">' +
              '<div style="text-align:center;width:160px;">Penerima,<div style="height:44px;"></div><strong>(' + s.namaKaryawan + ')</strong></div>' +
              '<div style="text-align:center;width:160px;">Disetujui Owner / HRD,<div style="height:44px;"></div><strong>(' + (s.createdBy || 'Owner') + ')</strong></div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  openModal(html);
}

function printSlipGajiPopup() {
  var area = document.getElementById('slipGajiPrintArea');
  if (!area) return;
  var win = window.open('', '_blank', 'width=840,height=720');
  if (!win) { window.print(); return; }
  win.document.write('<html><head><title>Slip Gaji Karyawan</title><style>body{margin:20px;font-family:Inter,system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style></head><body>' + area.outerHTML + '<script>window.onload=function(){window.print();};<\/script></body></html>');
  win.document.close();
}

function openCicilanModal(cicilanId) {
  var res = window.cachedHRDashboard || {};
  var emps = res.employees || [];
  if (emps.length === 0) {
    showToast('Tambahkan karyawan aktif terlebih dahulu.', 'warning');
    return;
  }
  var c = cicilanId ? (res.cicilanList || []).find(function(x) { return x.cicilanId === cicilanId; }) : null;
  var todayStr = res.todayStr || new Date().toISOString().slice(0, 10);
  var empOpts = emps.map(function(e) {
    var sel = c && c.karyawanId === e.karyawanId ? ' selected' : '';
    return '<option value="' + e.karyawanId + '"' + sel + '>' + e.namaLengkap + ' (' + e.bagian + ')</option>';
  }).join('');

  var html =
    '<div class="modal-card" style="max-width:520px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>' + (c ? '✏️ Edit Cicilan Barang' : '🛍️ Catat Kredit / Cicilan Barang Karyawan') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveCicilan(event, \'' + (cicilanId || '') + '\')">' +
          '<div style="display:grid;grid-template-columns:1.4fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Karyawan *</label><select id="cicEmpId" class="select-control" style="width:100%;" required>' + empOpts + '</select></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Tanggal Ambil *</label><input type="date" id="cicTanggal" class="input-control" style="width:100%;" value="' + (c ? c.tanggal : todayStr) + '" required></div>' +
          '</div>' +
          '<div style="margin-bottom:10px;"><label style="font-size:12px;font-weight:600;">Nama Barang yang Dicicil *</label><input type="text" id="cicBarang" class="input-control" style="width:100%;" required value="' + (c ? String(c.namaBarang).replace(/"/g, '&quot;') : '') + '" placeholder="Mis: HP Samsung / Sepatu / Jaket"></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Harga Total (Rp) *</label><input type="number" id="cicHarga" class="input-control" style="width:100%;" min="1000" step="5000" required value="' + (c ? c.hargaTotal : '') + '" oninput="recalcCicilanModalPreview()"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">DP Awal (Rp)</label><input type="number" id="cicDP" class="input-control" style="width:100%;" min="0" step="5000" value="' + (c ? c.dpAwal : 0) + '" oninput="recalcCicilanModalPreview()"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Tenor (x Gajian) *</label><input type="number" id="cicTenor" class="input-control" style="width:100%;" min="1" value="' + (c ? c.tenor : 4) + '" required oninput="recalcCicilanModalPreview()"></div>' +
          '</div>' +
          '<div style="background:#f8fafc;border:1px solid var(--border);border-radius:10px;padding:10px 12px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;">' +
            '<span style="font-size:12px;font-weight:600;">Potongan per Gajian (Rp):</span>' +
            '<input type="number" id="cicPerGajian" class="input-control" style="width:160px;font-weight:700;color:var(--primary);" min="1000" value="' + (c ? c.cicilanPerGajian : '') + '" required>' +
          '</div>' +
          '<div style="margin-bottom:12px;"><label style="font-size:12px;font-weight:600;">Catatan</label><input type="text" id="cicCatatan" class="input-control" style="width:100%;" value="' + (c ? String(c.catatan || '').replace(/"/g, '&quot;') : '') + '" placeholder="Catatan opsional"></div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveCicilan">Simpan Cicilan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
  if (!c) recalcCicilanModalPreview();
}

function recalcCicilanModalPreview() {
  var h = parseFloat(document.getElementById('cicHarga') ? document.getElementById('cicHarga').value : 0) || 0;
  var dp = parseFloat(document.getElementById('cicDP') ? document.getElementById('cicDP').value : 0) || 0;
  var t = Math.max(1, parseInt(document.getElementById('cicTenor') ? document.getElementById('cicTenor').value : 1, 10) || 1);
  var per = Math.round(Math.max(0, h - dp) / t);
  if (document.getElementById('cicPerGajian')) document.getElementById('cicPerGajian').value = per;
}

function handleSaveCicilan(e, cicilanId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveCicilan');
  var empId = document.getElementById('cicEmpId').value;
  var emps = (window.cachedHRDashboard && window.cachedHRDashboard.employees) || [];
  var emp = emps.find(function(x) { return x.karyawanId === empId; }) || {};
  callBackend('apiSaveCicilan', {
    cicilanId: cicilanId || undefined,
    karyawanId: empId,
    namaKaryawan: emp.namaLengkap || empId,
    tanggal: document.getElementById('cicTanggal').value,
    namaBarang: document.getElementById('cicBarang').value,
    hargaTotal: document.getElementById('cicHarga').value,
    dpAwal: document.getElementById('cicDP').value,
    tenor: document.getElementById('cicTenor').value,
    cicilanPerGajian: document.getElementById('cicPerGajian').value,
    catatan: document.getElementById('cicCatatan').value
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    window.hrFilterState.tab = 'cicilan';
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleBayarCicilanManual(cicilanId, namaBarang, defaultNom) {
  var val = prompt('Masukkan nominal pembayaran cicilan "' + namaBarang + '" (Rp):', defaultNom);
  if (!val) return;
  callBackend('apiBayarCicilan', cicilanId, val).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleDeleteCicilan(cicilanId, namaBarang) {
  if (!confirm('Hapus data cicilan "' + namaBarang + '"?')) return;
  callBackend('apiDeleteCicilan', cicilanId).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function openLemburModal() {
  var emps = (window.cachedHRDashboard && window.cachedHRDashboard.employees) || [];
  var todayStr = (window.cachedHRDashboard && window.cachedHRDashboard.todayStr) || new Date().toISOString().slice(0, 10);
  var empOpts = emps.map(function(e) {
    return '<option value="' + e.userId + '">' + e.namaLengkap + ' (' + e.departemen + ')</option>';
  }).join('');

  var content =
    '<div class="modal-card" style="max-width:460px;">' +
      '<div class="modal-header">' +
        '<h3>⏰ Catat Lembur Karyawan</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveLembur(event)">' +
          '<div style="margin-bottom:10px;">' +
            '<label style="font-size:12px;font-weight:600;">Karyawan *</label>' +
            '<select id="lmbKaryawan" class="select-control" style="width:100%;" required>' + empOpts + '</select>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Tanggal *</label><input type="date" id="lmbTanggal" class="input-control" style="width:100%;" value="' + todayStr + '" required></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Jumlah Jam *</label><input type="number" id="lmbJam" class="input-control" style="width:100%;" step="0.5" min="0.5" value="2" required></div>' +
          '</div>' +
          '<div style="margin-bottom:10px;">' +
            '<label style="font-size:12px;font-weight:600;">Tarif Lembur / Jam (Rp) *</label>' +
            '<input type="number" id="lmbTarif" class="input-control" style="width:100%;" min="1000" step="1000" value="15000" required>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Instruksi / Keterangan</label>' +
            '<input type="text" id="lmbKet" class="input-control" style="width:100%;" placeholder="Contoh: Kejar deadline order jersey tim">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveLembur">Simpan Lembur</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveLembur(e) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveLembur');
  var payload = {
    karyawanId: document.getElementById('lmbKaryawan').value,
    tanggal: document.getElementById('lmbTanggal').value,
    jumlahJam: document.getElementById('lmbJam').value,
    tarifPerJam: document.getElementById('lmbTarif').value,
    instruksiOwner: document.getElementById('lmbKet').value
  };
  callBackend('apiRecordLembur', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleProsesKasbon(kasbonId, isApprove) {
  if (!confirm((isApprove ? 'Setujui' : 'Tolak') + ' pengajuan kasbon ini?')) return;
  callBackend('apiProsesKasbon', kasbonId, isApprove).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleLunasiKasbon(kasbonId) {
  if (!confirm('Tandai kasbon ini sebagai LUNAS?')) return;
  callBackend('apiLunasiKasbon', kasbonId).then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleAbsenMasuk() {
  callBackend('apiAbsenMasuk').then(function(res) {
    showToast(res.message, res.status === 'Hadir' ? 'success' : 'neutral');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

function handleAbsenPulang() {
  callBackend('apiAbsenPulang').then(function(res) {
    showToast(res.message, 'success');
    loadHRDView(document.getElementById('viewContainer'));
  });
}

// ============================================================================
// 8. AUDIT TRAIL ACTIVITY LOG & SETTINGS
// ============================================================================
window.activityLogState = window.activityLogState || { page: 1, pageSize: 25, search: '' };

function handleActivityLogSearch(q) {
  window.activityLogState.search = (q || '').trim();
  window.activityLogState.page = 1;
  clearTimeout(window._actLogTimer);
  window._actLogTimer = setTimeout(function() {
    fetchActivityLogsTable();
  }, 250);
}

function loadActivityLogView(container) {
  var st = window.activityLogState || { page: 1, pageSize: 25, search: '' };
  container.innerHTML = 
    '<div class="content-card">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:10px;">' +
        '<div>' +
          '<h3 style="margin:0;">Audit Trail &amp; Log Aktivitas Sistem</h3>' +
          '<small style="color:var(--text-muted);">Riwayat lengkap sistem dengan pagination server (ringan &amp; cepat)</small>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
          '<input type="text" id="activityLogSearchInput" class="input-control search-input" style="min-width:220px;" value="' + String(st.search || '').replace(/"/g, '&quot;') + '" placeholder="🔍 Cari user / aktivitas / modul..." oninput="handleActivityLogSearch(this.value)">' +
        '</div>' +
      '</div>' +
      '<div class="table-responsive" id="activityLogBox">' +
        '<p style="padding: 24px; color: var(--text-muted);"><span class="spinner"></span> Memuat riwayat aktivitas audit...</p>' +
      '</div>' +
    '</div>';

  fetchActivityLogsTable();
}

function fetchActivityLogsTable() {
  var st = window.activityLogState || { page: 1, pageSize: 25, search: '' };
  return callBackend('apiGetActivityLogs', {
    page: st.page || 1,
    pageSize: normalizeArteesPageSize(st.pageSize),
    search: st.search || ''
  }).then(function(res) {
    var box = document.getElementById('activityLogBox');
    if (!box) return;

    var logs = Array.isArray(res) ? res : ((res && Array.isArray(res.items)) ? res.items : []);
    var pag = (res && res.pagination) ? res.pagination : { page: 1, pageSize: 25, totalItems: logs.length, totalPages: 1 };
    window.activityLogState.page = pag.page;
    window.activityLogState.pageSize = pag.pageSize;

    if (logs.length === 0) {
      box.innerHTML = '<p style="padding: 24px; color: var(--text-muted); text-align:center;">Tidak ada catatan aktivitas yang cocok.</p>';
      return;
    }

    var html = '<table class="data-table"><thead><tr>' +
      '<th>Waktu</th>' +
      '<th>Pengguna</th>' +
      '<th>Aktivitas</th>' +
      '<th>Modul</th>' +
      '<th>Keterangan / Alasan</th>' +
      '</tr></thead><tbody>';

    for (var i = 0; i < logs.length; i++) {
      var lg = logs[i];
      html += '<tr>' +
        '<td>' + lg.waktu + '</td>' +
        '<td><strong>' + lg.username + '</strong></td>' +
        '<td><span class="status-pill neutral">' + lg.aktivitas + '</span></td>' +
        '<td>' + lg.modul + '</td>' +
        '<td>' + lg.alasan + '</td>' +
      '</tr>';
    }
    html += '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'activityLogs',
        page: pag.page,
        pageSize: pag.pageSize,
        totalItems: pag.totalItems,
        totalPages: pag.totalPages,
        onChange: function(p, sz) {
          window.activityLogState.page = p;
          window.activityLogState.pageSize = sz;
          fetchActivityLogsTable();
        }
      });
    box.innerHTML = html;
  });
}

function loadSettingsView(container) {
  var isOwner = appState.user && String(appState.user.role || '').toUpperCase() === 'OWNER';
  var bp = getBusinessProfileConfig_();
  var sigUrl = window.cachedSignatureUrl || '';

  container.innerHTML = 
    '<div class="content-card" style="margin-bottom:20px;">' +
      '<div class="card-header">' +
        '<div>' +
          '<h3 style="margin:0;">Manajemen Akun Pengguna &amp; Foto Profil Role</h3>' +
          (isOwner ? '<small style="color:var(--text-muted);">Atur foto masing-masing role/akun, pantau login terakhir &amp; hak akses petugas (password hanya terlihat oleh Owner)</small>' : '') +
        '</div>' +
        '<button class="btn btn-primary" onclick="openUserModal()">' +
          '<svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg> Tambah Petugas Baru' +
        '</button>' +
      '</div>' +
      '<div class="table-responsive" id="usersTableBox">' +
        '<p style="padding: 24px; color: var(--text-muted);">Memuat daftar akun pengguna...</p>' +
      '</div>' +
      '<div style="padding:16px 20px;border-top:1px solid var(--border-color);background:#f8fafc;">' +
        '<div style="font-size:12px;font-weight:800;color:#0f172a;margin-bottom:8px;">🛡️ Ringkasan Hak Akses Tiap Role</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;font-size:11px;">' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>OWNER:</strong> Akses penuh + HPP Rahasia + Laba + Password &amp; Pengaturan</div>' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>ADMIN / ADMIN_ORDER:</strong> Semua menu operasional, order &amp; invoice (kecuali HPP Rahasia)</div>' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>SUBLIM:</strong> Lembar Kerja Produksi (Status Desain &amp; Sublim ON/OFF)</div>' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>CUTTING:</strong> Cutting Bahan &amp; Stok Kain (Kg)</div>' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>QC / PRESS:</strong> Lembar Kerja Produksi + Buat &amp; Kelola Surat Jalan Konveksi</div>' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>PACKING:</strong> Lembar Kerja + Cek &amp; Terima Surat Jalan + Kirim</div>' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>FINANCE:</strong> Keuangan, Arus Kas, Piutang &amp; Pusat Invoice</div>' +
          '<div style="background:#fff;padding:8px 10px;border-radius:8px;border:1px solid var(--border-color);"><strong>HRD:</strong> HRD, Data Karyawan, Presensi, Kasbon &amp; Slip Gaji</div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="content-card" style="margin-bottom:20px;">' +
      '<div class="card-header">' +
        '<div>' +
          '<h3 style="margin:0;">🏢 Identitas Usaha, Kontak Workshop &amp; Rekening Invoice</h3>' +
          '<small style="color:var(--text-muted);">Otomatis dipakai di Header, Footer, Info Pembayaran &amp; Syarat Ketentuan seluruh PDF Invoice &amp; Surat Jalan</small>' +
        '</div>' +
      '</div>' +
      '<form onsubmit="handleSaveBusinessProfile(event)" style="padding:20px;">' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin-bottom:12px;">' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Nama Usaha / Brand *</label>' +
            '<input type="text" id="bpNamaUsaha" class="input-control" style="width:100%;" required value="' + escExcelHtml_(bp.namaUsaha) + '">' +
          '</div>' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Tagline / Subjudul Usaha</label>' +
            '<input type="text" id="bpTagline" class="input-control" style="width:100%;" value="' + escExcelHtml_(bp.tagline) + '">' +
          '</div>' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">No. WhatsApp Resmi</label>' +
            '<input type="text" id="bpWhatsapp" class="input-control" style="width:100%;" value="' + escExcelHtml_(bp.whatsapp) + '">' +
          '</div>' +
        '</div>' +
        '<div style="margin-bottom:12px;">' +
          '<label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Alamat Workshop / Toko</label>' +
          '<input type="text" id="bpAlamat" class="input-control" style="width:100%;" value="' + escExcelHtml_(bp.alamat) + '">' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:12px;padding:12px;background:#f8fafc;border-radius:10px;border:1px solid var(--border-color);">' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Nama Bank (Invoice Pelanggan)</label>' +
            '<input type="text" id="bpBankName" class="input-control" style="width:100%;" value="' + escExcelHtml_(bp.bankName) + '">' +
          '</div>' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Nomor Rekening</label>' +
            '<input type="text" id="bpBankAccount" class="input-control" style="width:100%;" value="' + escExcelHtml_(bp.bankAccount) + '">' +
          '</div>' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Atas Nama Rekening</label>' +
            '<input type="text" id="bpBankHolder" class="input-control" style="width:100%;" value="' + escExcelHtml_(bp.bankHolder) + '">' +
          '</div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-bottom:14px;">' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Terms &amp; Conditions (Invoice Pelanggan)</label>' +
            '<textarea id="bpTermsPelanggan" class="input-control" rows="2" style="width:100%;resize:vertical;">' + escExcelHtml_(bp.termsPelanggan) + '</textarea>' +
          '</div>' +
          '<div><label style="display:block;font-size:12px;font-weight:700;margin-bottom:4px;">Terms &amp; Conditions (Invoice Jahit Mingguan)</label>' +
            '<textarea id="bpTermsJahit" class="input-control" rows="2" style="width:100%;resize:vertical;">' + escExcelHtml_(bp.termsJahit) + '</textarea>' +
          '</div>' +
        '</div>' +
        '<button type="submit" id="btnSaveBizProfile" class="btn btn-primary">💾 Simpan Identitas Usaha &amp; Rekening</button>' +
      '</form>' +
    '</div>' +

    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:16px;margin-bottom:20px;">' +
      '<div class="content-card" style="margin:0;">' +
        '<div class="card-header">' +
          '<div>' +
            '<h3 style="margin:0;">🎨 Logo Aplikasi Sidebar</h3>' +
            '<small style="color:var(--text-muted);">PNG/JPG/WebP, maks 1 MB</small>' +
          '</div>' +
        '</div>' +
        '<div style="padding:18px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;">' +
          '<div id="settingsLogoPreview" style="width:140px;height:72px;border-radius:12px;border:1px dashed #cbd5e1;background:#f8fafc;display:flex;align-items:center;justify-content:center;padding:8px;">' +
            (window.cachedAppLogoUrl ? '<img src="' + escExcelHtml_(window.cachedAppLogoUrl) + '" style="max-height:58px;max-width:124px;object-fit:contain;border-radius:8px;">' : '<span style="font-size:14px;font-weight:900;color:#4f46e5;">ARTEES™ (Default)</span>') +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px;flex:1;min-width:180px;">' +
            '<input type="file" id="appLogoFileInput" accept="image/*" class="input-control" style="width:100%;" onchange="handleAppLogoUpload(event)">' +
            '<button type="button" class="btn btn-secondary btn-sm" style="align-self:flex-start;" onclick="handleResetAppLogo()">↺ Kembalikan Logo Default</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="content-card" style="margin:0;">' +
        '<div class="card-header">' +
          '<div>' +
            '<h3 style="margin:0;">✍️ Tanda Tangan / Stempel Invoice</h3>' +
            '<small style="color:var(--text-muted);">Muncul di blok Signature PDF Invoice (PNG transparan disarankan, maks 1 MB)</small>' +
          '</div>' +
        '</div>' +
        '<div style="padding:18px;display:flex;align-items:center;gap:14px;flex-wrap:wrap;">' +
          '<div id="settingsSignaturePreview" style="width:140px;height:72px;border-radius:12px;border:1px dashed #cbd5e1;background:#f8fafc;display:flex;align-items:center;justify-content:center;padding:8px;text-align:center;">' +
            (sigUrl ? '<img src="' + escExcelHtml_(sigUrl) + '" style="max-height:58px;max-width:124px;object-fit:contain;border-radius:8px;">' : '<span style="font-size:11.5px;color:var(--text-muted);font-weight:600;">Belum ada tanda tangan / stempel</span>') +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px;flex:1;min-width:180px;">' +
            '<input type="file" id="appSignatureFileInput" accept="image/*" class="input-control" style="width:100%;" onchange="handleSignatureUpload(event)">' +
            '<button type="button" class="btn btn-secondary btn-sm" style="align-self:flex-start;" onclick="handleResetSignatureLogo()">🗑️ Hapus Tanda Tangan</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>' +

    '<div class="content-card">' +
      '<div class="card-header">' +
        '<div>' +
          '<h3 style="margin:0;">🖥️ Status Infrastruktur Server &amp; Database VPS</h3>' +
          '<small style="color:var(--text-muted);">Hostinger VPS + PostgreSQL • Backup Harian Otomatis 02.00 WIB • Realtime Sync Aktif</small>' +
        '</div>' +
        '<button class="btn btn-primary btn-sm" id="btnRunSetup" onclick="runDatabaseSetup()">🔄 Verifikasi Akun &amp; DB</button>' +
      '</div>' +
      '<div style="padding:18px 20px;">' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:14px;font-size:12px;">' +
          '<div style="padding:10px 12px;border-radius:10px;background:#f0fdf4;border:1px solid #bbf7d0;"><div style="font-size:10.5px;font-weight:700;color:#15803d;">SERVER &amp; DOMAIN</div><strong style="color:#166534;">artees.my.id (HTTPS + HTTP/2)</strong></div>' +
          '<div style="padding:10px 12px;border-radius:10px;background:#eff6ff;border:1px solid #bfdbfe;"><div style="font-size:10.5px;font-weight:700;color:#1d4ed8;">DATABASE UTAMA</div><strong style="color:#1e3a8a;">PostgreSQL Lokal VPS</strong></div>' +
          '<div style="padding:10px 12px;border-radius:10px;background:#faf5ff;border:1px solid #ddd6fe;"><div style="font-size:10.5px;font-weight:700;color:#6d28d9;">REALTIME &amp; CHAT</div><strong style="color:#4c1d95;">Ably Sync + Firebase Chat</strong></div>' +
          '<div style="padding:10px 12px;border-radius:10px;background:#fff7ed;border:1px solid #fed7aa;"><div style="font-size:10.5px;font-weight:700;color:#c2410c;">CADANGAN DATA</div><strong style="color:#9a3412;">Backup Otomatis 02.00 WIB</strong></div>' +
        '</div>' +
        (isOwner ? (
          '<details style="border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">' +
            '<summary style="padding:10px 14px;cursor:pointer;font-size:12px;font-weight:700;color:#475569;">⚙️ Opsi Lanjutan: Arsip Tarik Data dari Google Sheets (GAS)</summary>' +
            '<div style="padding:14px;border-top:1px solid #e2e8f0;background:#fff;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
                '<small style="color:var(--text-muted);">Gunakan hanya jika perlu menarik ulang arsip lama dari Google Apps Script.</small>' +
                '<a href="/migration" class="btn btn-secondary btn-sm" style="text-decoration:none;">Buka Halaman Migrasi ↗</a>' +
              '</div>' +
              '<form onsubmit="runGasToNeonSync(event)">' +
                '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;margin-bottom:10px;">' +
                  '<div><label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px;">Username Owner (GAS)</label><input type="text" id="migGasUser" class="input-control" style="width:100%;" value="owner" required></div>' +
                  '<div><label style="display:block;font-size:11.5px;font-weight:700;margin-bottom:4px;">Password Owner (GAS)</label><input type="password" id="migGasPass" class="input-control" style="width:100%;" placeholder="Password owner di GAS..." required></div>' +
                '</div>' +
                '<button type="submit" id="btnRunGasSync" class="btn btn-secondary btn-sm">⬇️ Tarik &amp; Sinkronkan Data GAS</button>' +
                '<div id="migResultBox"></div>' +
              '</form>' +
            '</div>' +
          '</details>'
        ) : '') +
      '</div>' +
    '</div>';

  callBackend('apiGetUsers').then(function(users) {
    var box = document.getElementById('usersTableBox');
    if (!box) return;
    window.cachedUsersList = users || [];

    var html = '<table class="data-table"><thead><tr>' +
      '<th style="width:68px;text-align:center;">Foto</th>' +
      '<th>Username</th>' +
      '<th>Nama Lengkap</th>' +
      '<th>Departemen</th>' +
      '<th>Role</th>' +
      (isOwner ? '<th>Password Login (Khusus Owner)</th>' : '') +
      '<th>Login Terakhir</th>' +
      '<th>Status</th>' +
      '<th>Aksi</th>' +
      '</tr></thead><tbody>';

    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      var pwdTxt = u.loginPassword || '';
      var initial = String(u.namaLengkap || u.username || 'U').trim().charAt(0).toUpperCase() || 'U';
      var avatarHtml = u.avatarUrl
        ? '<img src="' + escExcelHtml_(u.avatarUrl) + '" alt="' + escExcelHtml_(initial) + '" style="width:38px;height:38px;border-radius:50%;object-fit:cover;border:2px solid #e2e8f0;display:block;margin:0 auto;">'
        : '<div style="width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center;margin:0 auto;">' + escExcelHtml_(initial) + '</div>';

      var pwdCell = '';
      if (isOwner) {
        pwdCell = '<td>' +
          (pwdTxt
            ? '<div style="display:inline-flex;align-items:center;gap:6px;background:#f1f5f9;padding:3px 8px;border-radius:6px;">' +
                '<code id="pwdMask_' + i + '" data-pwd="' + pwdTxt.replace(/"/g, '&quot;') + '" data-shown="0" style="font-size:12px;">••••••</code>' +
                '<button type="button" class="btn btn-secondary btn-sm" style="padding:1px 6px;font-size:11px;" onclick="toggleUserPwdReveal(' + i + ')" title="Tampilkan / Sembunyikan">👁</button>' +
              '</div>'
            : '<small style="color:var(--text-muted);font-style:italic;">Edit sandi untuk catat</small>') +
        '</td>';
      }
      html += '<tr>' +
        '<td style="text-align:center;">' +
          '<div style="display:flex;flex-direction:column;align-items:center;gap:4px;">' +
            avatarHtml +
            (isOwner ? '<label style="font-size:10px;color:#4f46e5;font-weight:700;cursor:pointer;margin:0;" title="Upload Foto Profil Role Ini">' +
              '<input type="file" accept="image/*" style="display:none;" onchange="handleQuickUserAvatarUpload(event, \'' + escExcelHtml_(u.userId) + '\')">📷 Ubah</label>' : '') +
          '</div>' +
        '</td>' +
        '<td class="cell-highlight">' + escExcelHtml_(u.username) + '</td>' +
        '<td><strong>' + escExcelHtml_(u.namaLengkap) + '</strong><br><small>' + escExcelHtml_(u.nomorHp || '-') + '</small></td>' +
        '<td>' + escExcelHtml_(u.departemen) + '</td>' +
        '<td><span class="status-pill sublim">' + escExcelHtml_(u.role) + '</span></td>' +
        pwdCell +
        '<td><small style="color:var(--text-muted);">' + escExcelHtml_(u.lastLogin || '-') + '</small></td>' +
        '<td><span class="status-pill ' + (u.status === 'Aktif' ? 'success' : 'neutral') + '">' + escExcelHtml_(u.status) + '</span></td>' +
        '<td>' +
          '<div style="display:flex;gap:4px;">' +
            '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openUserModal(\'' + escExcelHtml_(u.userId) + '\')">Edit</button>' +
            (u.role !== 'OWNER' ? '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteUser(\'' + escExcelHtml_(u.userId) + '\', \'' + escExcelHtml_(u.namaLengkap) + '\')">Hapus</button>' : '') +
          '</div>' +
        '</td>' +
      '</tr>';
    }
    html += '</tbody></table>';
    box.innerHTML = html;
  });
}

function handleQuickUserAvatarUpload(event, userId) {
  var file = event.target && event.target.files && event.target.files[0];
  if (!file) return;
  if (file.size > 1048576) {
    showToast('Ukuran foto terlalu besar (' + (file.size / 1048576).toFixed(2) + ' MB). Maksimal 1 MB!', 'error');
    event.target.value = '';
    return;
  }
  showToast('Mengunggah foto profil role...', 'info');
  var reader = new FileReader();
  reader.onload = function(e) {
    callBackend('apiSaveUserAvatar', { userId: userId, base64Data: e.target.result, mimeType: file.type || 'image/png' }).then(function(res) {
      if (appState && appState.user && appState.user.userId === userId) {
        appState.user.avatarUrl = res.avatarUrl || '';
        localStorage.setItem('artees_user', JSON.stringify(appState.user));
        applyUserSidebarAvatar_(appState.user.avatarUrl, appState.user.namaLengkap);
      }
      showToast(res.message || 'Foto profil disimpan!', 'success');
      loadSettingsView(document.getElementById('viewContainer'));
    }).catch(function(err) {
      showToast('Gagal upload foto: ' + (err.message || err), 'error');
    });
  };
  reader.readAsDataURL(file);
}

function handleSaveBusinessProfile(e) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveBizProfile');
  var payload = {
    namaUsaha: document.getElementById('bpNamaUsaha').value.trim(),
    tagline: document.getElementById('bpTagline').value.trim(),
    whatsapp: document.getElementById('bpWhatsapp').value.trim(),
    alamat: document.getElementById('bpAlamat').value.trim(),
    bankName: document.getElementById('bpBankName').value.trim(),
    bankAccount: document.getElementById('bpBankAccount').value.trim(),
    bankHolder: document.getElementById('bpBankHolder').value.trim(),
    termsPelanggan: document.getElementById('bpTermsPelanggan').value.trim(),
    termsJahit: document.getElementById('bpTermsJahit').value.trim()
  };
  callBackend('apiSaveBusinessProfile', payload, btn).then(function(res) {
    window.cachedBusinessProfile = (res && res.businessProfile) ? res.businessProfile : payload;
    showToast((res && res.message) || 'Identitas usaha berhasil disimpan!', 'success');
  });
}

function handleSignatureUpload(event) {
  var file = event.target && event.target.files && event.target.files[0];
  if (!file) return;
  if (file.size > 1048576) {
    showToast('Ukuran gambar tanda tangan terlalu besar (' + (file.size / 1048576).toFixed(2) + ' MB). Maksimal 1 MB!', 'error');
    event.target.value = '';
    return;
  }
  showToast('Mengunggah tanda tangan / stempel invoice...', 'info');
  var reader = new FileReader();
  reader.onload = function(e) {
    callBackend('apiSaveSignatureLogo', { base64Data: e.target.result, mimeType: file.type || 'image/png' }).then(function(res) {
      window.cachedSignatureUrl = (res && res.signatureUrl) || '';
      applyTopAppSignature(window.cachedSignatureUrl);
      showToast((res && res.message) || 'Tanda tangan/stempel berhasil disimpan!', 'success');
    }).catch(function(err) {
      showToast('Gagal upload tanda tangan: ' + (err.message || err), 'error');
    });
  };
  reader.readAsDataURL(file);
}

function handleResetSignatureLogo() {
  if (!confirm('Hapus gambar tanda tangan / stempel pada cetakan Invoice PDF?')) return;
  callBackend('apiSaveSignatureLogo', { reset: true }).then(function(res) {
    window.cachedSignatureUrl = '';
    applyTopAppSignature('');
    showToast((res && res.message) || 'Gambar tanda tangan dihapus.', 'success');
  });
}

function toggleUserPwdReveal(idx) {
  var el = document.getElementById('pwdMask_' + idx);
  if (!el) return;
  var shown = el.getAttribute('data-shown') === '1';
  if (shown) {
    el.textContent = '••••••';
    el.setAttribute('data-shown', '0');
  } else {
    el.textContent = el.getAttribute('data-pwd') || '';
    el.setAttribute('data-shown', '1');
  }
}

function handleAppLogoUpload(event) {
  var file = event.target.files[0];
  if (!file) return;
  if (file.size > 1048576) {
    showToast('Ukuran logo terlalu besar (' + (file.size / 1048576).toFixed(2) + ' MB). Maksimal 1 MB!', 'error');
    event.target.value = '';
    return;
  }
  showToast('Mengunggah logo ke Google Drive...', 'info');
  var reader = new FileReader();
  reader.onload = function(e) {
    callBackend('apiSaveAppLogo', { base64Data: e.target.result, mimeType: file.type || 'image/png' }).then(function(res) {
      window.cachedAppLogoUrl = res.logoUrl || '';
      applyTopAppLogo(window.cachedAppLogoUrl);
      showToast(res.message || 'Logo berhasil diganti!', 'success');
    }).catch(function(err) {
      showToast('Gagal ganti logo: ' + (err.message || err), 'error');
    });
  };
  reader.readAsDataURL(file);
}

function handleResetAppLogo() {
  if (!confirm('Kembalikan logo kotak Sidebar ke huruf "A" default?')) return;
  callBackend('apiSaveAppLogo', { reset: true }).then(function(res) {
    window.cachedAppLogoUrl = '';
    applyTopAppLogo('');
    showToast(res.message || 'Logo dikembalikan ke default.', 'success');
  });
}

function runDatabaseSetup() {
  var btn = document.getElementById('btnRunSetup');
  callBackend('apiSetupDatabase', undefined, btn).then(function(res) {
    showToast(res.message || 'Safe Migration selesai!', 'success');
  });
}

// ============================================================================
// MODAL DIALOG CONTROLLERS (FAST PASTE NAMESET, FORM ORDER, QC, CUTTING)
// ============================================================================
function openModal(htmlContent) {
  var overlay = document.getElementById('modalOverlay');
  var container = document.getElementById('modalContainer');
  container.innerHTML = htmlContent;
  overlay.classList.add('active');
}

function closeModal() {
  window._activeOrderDetailModal = null;
  var overlay = document.getElementById('modalOverlay');
  overlay.classList.remove('active');
}

window.currentOrderItems = [];

function openOrderModal(tipeOrder, editData) {
  if (!getStagePermissions().canSeeFinance) {
    showToast('Akses ditolak: Hanya Owner dan Admin yang berhak membuat/mengedit pesanan.', 'error');
    return;
  }
  var editOrd = (editData && editData.order) ? editData.order : null;
  var isEditMode = !!editOrd;
  var isOnline = (tipeOrder === 'Online');
  var isMakloon = (tipeOrder === 'Makloon');
  window.currentOrderTipe = tipeOrder || (editOrd && editOrd.tipeOrder) || 'Online';
  var today = new Date().toISOString().split('T')[0];

  var validInitModels = (!isMakloon && typeof getPricelistModels === 'function') ? getPricelistModels() : [];
  var defInitModel = validInitModels.length > 0
    ? validInitModels[0]
    : ((window.cachedMasterModels && window.cachedMasterModels.length > 0)
      ? window.cachedMasterModels[0].namaModel
      : 'Jersey Print Depan');

  // Inisialisasi item baju (dari data edit atau 1 item awal)
  if (isEditMode && editData.items && editData.items.length > 0) {
    var editNamesets = editData.namesets || [];
    window.currentOrderItems = editData.items.map(function(itm, idx) {
      var matchNs = editNamesets.find(function(n) { return n.itemId === itm.itemId; }) || (idx === 0 && editNamesets.length === 1 ? editNamesets[0] : null);
      return {
        id: Date.now() + idx + Math.random(),
        namaModel: itm.namaModel || defInitModel,
        materialKain: itm.materialKain || itm.material || 'Milano',
        ukuran: (itm.sizeBreakdown && itm.sizeBreakdown.ukuran) ? itm.sizeBreakdown.ukuran : (itm.ukuran && itm.ukuran !== '{}' ? itm.ukuran : 'L (Dewasa)'),
        lengan: itm.modelLengan || 'Pendek',
        customAddons: (function() {
          var m = String(itm.catatanItem || '').match(/\[Custom:\s*([^\]]+)\]/i);
          return m ? m[1].split(',').map(function(s) { return s.trim(); }).filter(Boolean) : [];
        })(),
        makloonKomponen: (function() {
          var mk = String(itm.catatanItem || '').match(/\[Komponen:\s*([^\]]+)\]/i);
          return mk ? mk[1].split(',').map(function(s) { return s.trim(); }).filter(Boolean) : ['Badan Depan', 'Belakang', 'Tangan', 'Kerah', 'Aplikasi'];
        })(),
        namaPemain: matchNs ? (matchNs.namaPemain || '') : '',
        noPunggung: matchNs ? (matchNs.nomorPunggung || '') : '',
        harga: parseFloat(itm.hargaSatuan) || 125000,
        totalPcs: parseInt(itm.totalPcs, 10) || 1,
        fotoDepan: itm.fotoDepan || '',
        fotoBelakang: itm.fotoBelakang || '',
        fotoKerah: itm.fotoKerah || '',
        fotoBawah: itm.fotoBawah || '',
        catatan: String(itm.catatanItem || '').replace(/\[(?:Custom|Komponen):\s*[^\]]*\]\s*/gi, '').trim()
      };
    });
  } else {
    window.currentOrderItems = [
      {
        id: Date.now(),
        namaModel: isMakloon ? 'Setelan' : defInitModel,
        materialKain: isMakloon ? '' : 'Milano',
        ukuran: 'L (Dewasa)',
        lengan: isMakloon ? '-' : 'Pendek',
        customAddons: [],
        makloonKomponen: ['Badan Depan', 'Belakang', 'Tangan', 'Kerah', 'Aplikasi'],
        namaPemain: '',
        noPunggung: '',
        harga: isMakloon ? 0 : 125000,
        totalPcs: 1,
        fotoDepan: '',
        fotoBelakang: '',
        fotoKerah: '',
        fotoBawah: '',
        catatan: ''
      }
    ];
  }

  var editOrderIdVal = isEditMode ? editOrd.orderId : '';

  var content = 
    '<div class="modal-card" style="max-width:920px;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">' + (isEditMode ? ('Edit Order ' + (editOrd.nomorOrder || editOrd.orderId) + ' (' + tipeOrder + ')') : (isMakloon ? 'Input Order Makloon Sublim (Multi-Setelan &amp; Multi-Size)' : ('Input Order ' + tipeOrder + ' (Multi-Desain & Multi-Baju)'))) + '</h3>' +
          '<small style="color:var(--text-muted);">' + (isMakloon ? 'Khusus operasional &amp; Jobsheet PDF (Print + Press / Print Saja). Harga meteran tetap diinput di Invoice Makloon.' : 'Satu nomor resi / pesanan bisa berisi banyak baju dengan beda desain, beda ukuran &amp; beda nameset') + '</small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form id="formOrderNew" onsubmit="handleSaveOrder(event, \'' + tipeOrder + '\', \'' + editOrderIdVal + '\')">' +

          // 1. INFORMASI RESI & PELANGGAN
          '<div style="background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border-color);margin-bottom:14px;">' +
            '<div style="font-size:11px;font-weight:700;color:var(--primary);text-transform:uppercase;margin-bottom:8px;">1. Informasi Resi & Data Pelanggan</div>' +
            '<div style="display:grid;grid-template-columns:1.5fr 1fr;gap:12px;margin-bottom:10px;">' +
              '<div>' +
                '<label style="font-size:12px;font-weight:600;display:flex;justify-content:space-between;">' +
                  '<span>Nama Pelanggan / Tim *</span>' +
                  '<span style="color:#7c3aed;font-size:11px;cursor:pointer;" onclick="openCustomerModal()">+ Kelola CRM</span>' +
                '</label>' +
                '<div style="display:flex;gap:6px;">' +
                  '<div style="position:relative;flex:1;">' +
                    '<input type="text" id="ordPelanggan" class="input-control" style="width:100%;" placeholder="Ketik / pilih pelanggan langganan..." autocomplete="off" required ' +
                      'onfocus="showCustomerDropdown(this.value)" ' +
                      'oninput="showCustomerDropdown(this.value); handleCustomerSelect(this.value);" ' +
                      'onblur="setTimeout(hideCustomerDropdown, 180)">' +
                    '<div id="customerCustomDropdown" style="display:none;position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:200;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;box-shadow:0 10px 25px rgba(15,23,42,0.14);max-height:220px;overflow-y:auto;"></div>' +
                  '</div>' +
                  '<button type="button" class="btn btn-secondary btn-sm" onclick="openCustomerModal()" title="Tambah Pelanggan Baru">+ Baru</button>' +
                '</div>' +
              '</div>' +
              '<div>' +
                '<label style="font-size:12px;font-weight:600;">Nomor WhatsApp *</label>' +
                '<input type="text" id="ordNoWa" class="input-control" style="width:100%;" placeholder="08123456789" required>' +
              '</div>' +
            '</div>' +

            (isOnline ? 
              '<input type="hidden" id="ordPlatform" value="Shopee">' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:4px;">' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Nama Penerima *</label>' +
                  '<input type="text" id="ordAkunToko" class="input-control" style="width:100%;" placeholder="Contoh: Budi Santoso" required>' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Target Deadline *</label>' +
                  '<input type="date" id="ordDeadline" class="input-control" style="width:100%;" value="' + today + '" required>' +
                '</div>' +
              '</div>' :
              (isMakloon ?
              '<div style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:12px;margin-bottom:4px;">' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Nama PO *</label>' +
                  '<input type="text" id="ordNamaPo" class="input-control" style="width:100%;" placeholder="Contoh: PO Tim Futsal Garuda" required>' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Layanan Makloon *</label>' +
                  '<select id="ordJenisPesanan" class="select-control" style="width:100%;">' +
                    '<option value="Print + Press">Print + Press</option>' +
                    '<option value="Print Saja">Print Saja</option>' +
                  '</select>' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Target Deadline *</label>' +
                  '<input type="date" id="ordDeadline" class="input-control" style="width:100%;" value="' + today + '" required>' +
                '</div>' +
              '</div>' :
              '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:10px;">' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Nama PO</label>' +
                  '<input type="text" id="ordNamaPo" class="input-control" style="width:100%;" placeholder="Contoh: PO Tim Futsal Garuda">' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Sumber Pesanan</label>' +
                  '<input type="text" id="ordSumber" class="input-control" style="width:100%;" placeholder="Pelanggan Langsung / Tim Futsal">' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Jenis Paket Pesanan</label>' +
                  '<select id="ordJenisPesanan" class="select-control" style="width:100%;">' +
                    '<option value="Full Order">Full Order (Setelan Jersey + Celana)</option>' +
                    '<option value="Jersey Atasan Saja">Jersey Atasan Saja</option>' +
                    '<option value="Maklun Print Press">Maklun Print Press Saja</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1.5fr 1fr;gap:12px;">' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Bahan Utama Kain (Sinkron Master Pricelist) *</label>' +
                  '<select id="ordMaterialKain" class="select-control" style="width:100%;" onchange="updateDefaultMaterial(this.value)">' +
                    '<option value="Milano">Milano</option>' +
                  '</select>' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Target Deadline *</label>' +
                  '<input type="date" id="ordDeadline" class="input-control" style="width:100%;" value="' + today + '" required>' +
                '</div>' +
              '</div>')
            ) +
          '</div>' +

          // 2. REPEATER DAFTAR BAJU / DESAIN DALAM 1 RESI
          '<div style="margin-bottom:14px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
              '<label style="font-size:13px;font-weight:700;color:var(--text-main);display:flex;align-items:center;gap:6px;">' +
                '<svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2l4 4h-3v6h-2V6H8l4-4zm7 10h-2v7H7v-7H5v7a2 2 0 002 2h10a2 2 0 002-2v-7z"/></svg> 2. Rincian Baju & Foto Desain per Pcs (Bisa 1 sampai 20+ Pcs)' +
              '</label>' +
              '<div style="display:flex;gap:8px;align-items:center;">' +
                (!isOnline ? '<button type="button" class="btn btn-secondary btn-sm" onclick="openImportOrderExcelModal()" style="font-weight:700;color:#059669;border-color:#a7f3d0;background:#ecfdf5;">📥 Import Excel / CSV</button>' : '') +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="addOrderItem()" style="font-weight:700;color:var(--primary);">' +
                  (isMakloon ? '+ Tambah Setelan / Desain Baru' : '+ Tambah Baju / Desain Baru') +
                '</button>' +
              '</div>' +
            '</div>' +

            '<div id="orderItemsContainer"></div>' +
          '</div>' +

          // 3. KALKULASI TOTAL TAGIHAN
          '<div style="background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border-color);margin-bottom:14px;">' +
            (isMakloon ?
              '<div style="display:grid;grid-template-columns:1fr 2fr;gap:12px;align-items:center;">' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Total Kuantitas (PCS)</label>' +
                  '<input type="number" id="ordTotalPcs" class="input-control" style="width:100%;font-weight:700;background:#fff;" readonly value="1">' +
                '</div>' +
                '<div style="font-size:12px;color:#475569;background:#fff7ed;border:1px solid #fed7aa;padding:8px 12px;border-radius:8px;">' +
                  '💡 <strong>Info Tagihan:</strong> Form ini khusus operasional &amp; cetak <strong>Jobsheet PDF</strong>. Harga meteran tetap diinput di menu <strong>Invoice Makloon</strong>.' +
                '</div>' +
              '</div>' :
              '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Total Kuantitas (PCS)</label>' +
                  '<input type="number" id="ordTotalPcs" class="input-control" style="width:100%;font-weight:700;background:#fff;" readonly value="1">' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Potongan Biaya Layanan Marketplace (Rp)</label>' +
                  '<input type="number" id="ordBiayaAdminMp" class="input-control" style="width:100%;" value="0" oninput="recalcOrderTotals()">' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:12px;font-weight:600;">Total Tagihan Bersih (Rp)</label>' +
                  '<input type="text" id="ordTotalTagihanDisp" class="input-control" style="width:100%;font-weight:800;color:var(--primary);background:#fff;" readonly value="Rp 125.000">' +
                '</div>' +
              '</div>'
            ) +
          '</div>' +

          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveOrderSubmit">' + (isEditMode ? 'Simpan Perubahan Order & Foto' : 'Simpan Pesanan & Upload Foto Google Drive') + '</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';

  openModal(content);

  if (isEditMode && editOrd) {
    if (document.getElementById('ordPelanggan')) document.getElementById('ordPelanggan').value = editOrd.namaPelanggan || '';
    if (document.getElementById('ordNoWa')) document.getElementById('ordNoWa').value = (editOrd.nomorWa && editOrd.nomorWa !== '-') ? editOrd.nomorWa : '';
    if (document.getElementById('ordPlatform') && editOrd.platform) document.getElementById('ordPlatform').value = editOrd.platform;
    if (document.getElementById('ordAkunToko')) document.getElementById('ordAkunToko').value = (editOrd.akunToko && editOrd.akunToko !== '-') ? editOrd.akunToko : '';
    if (document.getElementById('ordNamaPo')) document.getElementById('ordNamaPo').value = (editOrd.akunToko && editOrd.akunToko !== '-') ? editOrd.akunToko : '';
    if (document.getElementById('ordNoMp')) document.getElementById('ordNoMp').value = (editOrd.nomorMarketplace && editOrd.nomorMarketplace !== '-') ? editOrd.nomorMarketplace : '';
    if (document.getElementById('ordSumber')) document.getElementById('ordSumber').value = (editOrd.sumberPesanan && editOrd.sumberPesanan !== '-') ? editOrd.sumberPesanan : '';
    if (document.getElementById('ordJenisPesanan') && editOrd.jenisPesanan) document.getElementById('ordJenisPesanan').value = editOrd.jenisPesanan;
    if (document.getElementById('ordDeadline') && editOrd.deadline && editOrd.deadline !== '-') document.getElementById('ordDeadline').value = String(editOrd.deadline).substring(0, 10);
    if (document.getElementById('ordBiayaAdminMp')) document.getElementById('ordBiayaAdminMp').value = editOrd.biayaAdminMarketplace || 0;
  }

  // Ambil data pelanggan dari memori jika sudah ada (< 5 menit) agar modal terbuka instan tanpa lag
  var nowMs = Date.now();
  if (!window.customerMasterList || window.customerMasterList.length === 0 || (nowMs - (window._customersLoadedAt || 0) > 300000)) {
    callBackend('apiGetCustomers', '').then(function(res) {
      if (res && res.customers) {
        window.customerMasterList = res.customers;
        window._customersLoadedAt = Date.now();
        var inp = document.getElementById('ordPelanggan');
        var dd = document.getElementById('customerCustomDropdown');
        if (inp && dd && document.activeElement === inp) {
          showCustomerDropdown(inp.value);
        }
      }
    });
  }

  if (typeof populateOrderMaterialHeaderSelect === 'function') {
    populateOrderMaterialHeaderSelect();
  }
  if (!isMakloon && typeof recalcAllItemsFromPricelist === 'function') {
    recalcAllItemsFromPricelist();
  }

  // Sinkronkan Pricelist & Master Model dari memori jika sudah ada (< 5 menit), atau fetch jika belum ada
  if (!window.cachedPricelistRules || window.cachedPricelistRules.length === 0 || (nowMs - (window._pricelistLoadedAt || 0) > 300000)) {
    callBackend('apiGetPricelist', '').then(function(res) {
      if (res) {
        if (res.rules) window.cachedPricelistRules = res.rules;
        if (res.models && res.models.length > 0) window.cachedMasterModels = res.models;
        window._pricelistLoadedAt = Date.now();

        if (typeof populateOrderMaterialHeaderSelect === 'function') {
          populateOrderMaterialHeaderSelect();
        }

        if (!isMakloon) {
          var validModels = (typeof getPricelistModels === 'function') ? getPricelistModels() : [];
          if (window.currentOrderItems && window.currentOrderItems.length > 0 && validModels.length > 0) {
            for (var idx = 0; idx < window.currentOrderItems.length; idx++) {
              var item = window.currentOrderItems[idx];
              if (validModels.indexOf(item.namaModel) === -1) {
                item.namaModel = validModels[0];
              }
              var validMats = getPricelistMaterialsForModel(item.namaModel);
              if (validMats.length > 0 && validMats.indexOf(item.materialKain) === -1) {
                item.materialKain = validMats[0];
              }
            }
          }
          if (typeof recalcAllItemsFromPricelist === 'function') recalcAllItemsFromPricelist();
          renderOrderItemsList();
        }
      }
    });
  }

  renderOrderItemsList();
}

function getPricelistModels() {
  var rules = window.cachedPricelistRules || [];
  var seen = {};
  var list = [];
  for (var i = 0; i < rules.length; i++) {
    var m = String(rules[i].namaModel || '').trim();
    if (!m || m.toLowerCase() === 'semua model') continue;
    if ((Number(rules[i].hargaJual) || 0) <= 0) continue;
    if (!seen[m.toLowerCase()]) {
      seen[m.toLowerCase()] = true;
      list.push(m);
    }
  }
  if (list.length === 0 && window.cachedMasterModels && window.cachedMasterModels.length > 0) {
    for (var j = 0; j < window.cachedMasterModels.length; j++) {
      var mm = String(window.cachedMasterModels[j].namaModel || '').trim();
      if (mm && !seen[mm.toLowerCase()]) {
        seen[mm.toLowerCase()] = true;
        list.push(mm);
      }
    }
  }
  return list;
}

function prioritizeDefaultMilano(list) {
  if (!Array.isArray(list)) return ['Milano'];
  var out = [];
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var val = String(list[i] || '').trim();
    if (!val) continue;
    var low = val.toLowerCase();
    if (low === 'milano dryfit premium 160gsm') continue;
    if (!seen[low]) {
      seen[low] = true;
      out.push(val);
    }
  }
  var mIdx = -1;
  for (var j = 0; j < out.length; j++) {
    if (out[j].toLowerCase() === 'milano') { mIdx = j; break; }
  }
  if (mIdx > 0) {
    var milanoVal = out.splice(mIdx, 1)[0];
    out.unshift(milanoVal);
  }
  if (out.length === 0) out.push('Milano');
  return out;
}

function getAllPricelistMaterials() {
  var rules = window.cachedPricelistRules || [];
  var seen = {};
  var list = [];
  for (var i = 0; i < rules.length; i++) {
    var b = String(rules[i].bahanKain || '').trim();
    if (!b || b.toLowerCase() === 'semua bahan' || b.toLowerCase() === 'semua') continue;
    if (b.toLowerCase() === 'milano dryfit premium 160gsm') continue;
    if (!seen[b.toLowerCase()]) {
      seen[b.toLowerCase()] = true;
      list.push(b);
    }
  }
  return prioritizeDefaultMilano(list);
}

function getPricelistMaterialsForModel(namaModel) {
  var rules = window.cachedPricelistRules || [];
  var m = String(namaModel || '').trim().toLowerCase();
  var seen = {};
  var list = [];
  var hasAllBahanRule = false;

  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    if (String(r.namaModel || '').trim().toLowerCase() !== m) continue;
    if ((Number(r.hargaJual) || 0) <= 0) continue;
    var b = String(r.bahanKain || '').trim();
    var bl = b.toLowerCase();
    if (bl === 'semua bahan' || bl === 'semua') {
      hasAllBahanRule = true;
      continue;
    }
    if (bl === 'milano dryfit premium 160gsm') continue;
    if (b && !seen[bl]) {
      seen[bl] = true;
      list.push(b);
    }
  }

  if (hasAllBahanRule || list.length === 0) {
    var allMats = getAllPricelistMaterials();
    for (var j = 0; j < allMats.length; j++) {
      var am = allMats[j];
      if (!seen[am.toLowerCase()]) {
        seen[am.toLowerCase()] = true;
        list.push(am);
      }
    }
  }

  return prioritizeDefaultMilano(list);
}

function populateOrderMaterialHeaderSelect() {
  var sel = document.getElementById('ordMaterialKain');
  if (!sel) return;
  var mats = getAllPricelistMaterials();
  if (mats.length === 0) mats = ['Milano'];
  var cur = sel.value;
  if (!cur || mats.indexOf(cur) === -1) {
    cur = mats.indexOf('Milano') !== -1 ? 'Milano' : mats[0];
  }
  var html = '';
  for (var i = 0; i < mats.length; i++) {
    var esc = mats[i].replace(/"/g, '&quot;');
    html += '<option value="' + esc + '"' + (mats[i] === cur ? ' selected' : '') + '>' + mats[i] + '</option>';
  }
  sel.innerHTML = html;
}

function buildPricelistModelOptions(selectedName) {
  var models = getPricelistModels();
  if (models.length === 0 && window.cachedMasterModels && window.cachedMasterModels.length > 0) {
    models = window.cachedMasterModels.map(function(x) { return x.namaModel; }).filter(Boolean);
  }
  if (models.length === 0) {
    models = ['Jersey Print Depan'];
  }
  return models.map(function(m) {
    var sel = (m === selectedName) ? ' selected' : '';
    return '<option value="' + m.replace(/"/g, '&quot;') + '"' + sel + '>' + m + '</option>';
  }).join('');
}

function buildPricelistMaterialOptions(namaModel, selectedBahan) {
  var mats = getPricelistMaterialsForModel(namaModel);
  return mats.map(function(b) {
    var sel = (b === selectedBahan) ? ' selected' : '';
    return '<option value="' + b.replace(/"/g, '&quot;') + '"' + sel + '>' + b + '</option>';
  }).join('');
}

function getPricelistLenganList() {
  var defaults = ['Lengan Pendek', 'Lengan Panjang', 'Reglan Pendek', 'Reglan Panjang'];
  var rules = window.cachedPricelistRules || [];
  var seen = {};
  var list = [];
  for (var i = 0; i < rules.length; i++) {
    var u = String(rules[i].ukuran || '').trim();
    if (u.toLowerCase().indexOf('lengan:') === 0) {
      var name = u.substring(7).trim();
      if (name && !seen[name.toLowerCase()]) {
        seen[name.toLowerCase()] = true;
        list.push(name);
      }
    }
  }
  for (var d = 0; d < defaults.length; d++) {
    if (!seen[defaults[d].toLowerCase()]) {
      seen[defaults[d].toLowerCase()] = true;
      list.push(defaults[d]);
    }
  }
  return list;
}

function buildPricelistLenganOptions(selectedLengan) {
  var list = getPricelistLenganList();
  var selLow = String(selectedLengan || 'Lengan Pendek').trim().toLowerCase();
  if (selLow === 'pendek') selLow = 'lengan pendek';
  if (selLow === 'panjang') selLow = 'lengan panjang';
  return list.map(function(lg) {
    var sel = (lg.toLowerCase() === selLow) ? ' selected' : '';
    return '<option value="' + lg.replace(/"/g, '&quot;') + '"' + sel + '>' + lg + '</option>';
  }).join('');
}

function getPricelistCustomAddons() {
  var rules = window.cachedPricelistRules || [];
  var list = [];
  var seen = {};
  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    var mLow = String(r.namaModel || '').trim().toLowerCase();
    var bLow = String(r.bahanKain || '').trim().toLowerCase();
    var uRaw = String(r.ukuran || '').trim();
    if (mLow === 'semua model' && (bLow === 'semua bahan' || bLow === 'semua' || bLow === '') && uRaw.toLowerCase().indexOf('custom:') === 0) {
      var name = uRaw.replace(/^custom:\s*/i, '').trim();
      if (name && !seen[name.toLowerCase()]) {
        seen[name.toLowerCase()] = true;
        list.push({ name: name, harga: Number(r.hargaJual) || 0 });
      }
    }
  }
  return list;
}

function computeCustomAddonsTotal(customAddonsArr) {
  if (!Array.isArray(customAddonsArr) || customAddonsArr.length === 0) return 0;
  var available = getPricelistCustomAddons();
  var priceMap = {};
  for (var i = 0; i < available.length; i++) {
    priceMap[available[i].name.toLowerCase()] = available[i].harga;
  }
  var total = 0;
  for (var j = 0; j < customAddonsArr.length; j++) {
    var key = String(customAddonsArr[j] || '').trim().toLowerCase();
    if (priceMap.hasOwnProperty(key)) {
      total += priceMap[key];
    }
  }
  return total;
}

function toggleItemMakloonKomponen(idx, compName) {
  if (!window.currentOrderItems || !window.currentOrderItems[idx]) return;
  var it = window.currentOrderItems[idx];
  if (!Array.isArray(it.makloonKomponen)) {
    it.makloonKomponen = ['Badan Depan', 'Belakang', 'Tangan', 'Kerah', 'Aplikasi'];
  }
  var targetLow = String(compName || '').trim().toLowerCase();
  var foundIdx = -1;
  for (var i = 0; i < it.makloonKomponen.length; i++) {
    if (String(it.makloonKomponen[i] || '').trim().toLowerCase() === targetLow) {
      foundIdx = i;
      break;
    }
  }
  if (foundIdx >= 0) {
    it.makloonKomponen.splice(foundIdx, 1);
  } else {
    it.makloonKomponen.push(compName);
  }
  renderOrderItemsList();
}

function toggleItemCustomAddon(idx, addonName) {
  if (!window.currentOrderItems || !window.currentOrderItems[idx]) return;
  var it = window.currentOrderItems[idx];
  if (!Array.isArray(it.customAddons)) it.customAddons = [];
  var targetLow = String(addonName || '').trim().toLowerCase();
  var foundIdx = -1;
  for (var i = 0; i < it.customAddons.length; i++) {
    if (String(it.customAddons[i] || '').trim().toLowerCase() === targetLow) {
      foundIdx = i;
      break;
    }
  }
  if (foundIdx >= 0) {
    it.customAddons.splice(foundIdx, 1);
  } else {
    it.customAddons.push(addonName);
  }
  if (typeof computeAutoPricelistPrice === 'function') {
    var autoHarga = computeAutoPricelistPrice(it.namaModel, it.materialKain, it.ukuran, null, it.lengan, it.customAddons);
    if (autoHarga > 0) {
      it.harga = autoHarga;
    }
  }
  renderOrderItemsList();
}

function buildMasterModelOptions(selectedName) {
  var models = window.cachedMasterModels && window.cachedMasterModels.length > 0 ? window.cachedMasterModels : [
    { namaModel: 'Jersey V-Neck Pendek' },
    { namaModel: 'Jersey Kerah Wangky' },
    { namaModel: 'Jersey Lengan Panjang' },
    { namaModel: 'Jersey Kiper Padded' },
    { namaModel: 'Celana Printing' }
  ];
  var found = false;
  var opts = models.map(function(m) {
    var sel = (m.namaModel === selectedName) ? ' selected' : '';
    if (sel) found = true;
    return '<option value="' + (m.namaModel || '').replace(/"/g, '&quot;') + '"' + sel + '>' + m.namaModel + '</option>';
  }).join('');
  if (selectedName && !found) {
    opts = '<option value="' + selectedName.replace(/"/g, '&quot;') + '" selected>' + selectedName + '</option>' + opts;
  }
  return opts;
}

function quickAddMasterModel(itemIdx) {
  var namaBaru = prompt('Masukkan nama model jersey baru (akan tersimpan permanen di Dropdown Master):');
  if (!namaBaru || !namaBaru.trim()) return;
  var tarifStr = '0';
  if (getStagePermissions().canSeeFinance) {
    tarifStr = prompt('Tarif jahit konveksi per PCS untuk "' + namaBaru.trim() + '" (Rp, boleh 0 jika belum tahu):', '12000');
    if (tarifStr === null) return;
  }
  callBackend('apiSaveMasterModel', { namaModel: namaBaru.trim(), tarifJahit: parseFloat(tarifStr) || 0 }).then(function(res) {
    showToast(res.message, 'success');
    callBackend('apiGetMasterModels').then(function(mdls) {
      window.cachedMasterModels = mdls || [];
      if (itemIdx !== undefined && window.currentOrderItems && window.currentOrderItems[itemIdx]) {
        window.currentOrderItems[itemIdx].namaModel = namaBaru.trim();
        renderOrderItemsList();
      } else if (appState.currentTab === 'suratJalan') {
        loadSuratJalanView(document.getElementById('viewContainer'));
      }
    });
  });
}

function renderOrderItemsList() {
  var box = document.getElementById('orderItemsContainer');
  if (!box) return;
  var isMakloonMode = (window.currentOrderTipe === 'Makloon');

  var html = '';
  for (var i = 0; i < window.currentOrderItems.length; i++) {
    var it = window.currentOrderItems[i];
    var stdList = ['XS (Dewasa)', 'S (Dewasa)', 'M (Dewasa)', 'L (Dewasa)'];
    var isStdSize = stdList.indexOf(it.ukuran) !== -1 || String(it.ukuran || '').indexOf('Standar') !== -1;
    if (isStdSize && stdList.indexOf(it.ukuran) === -1) {
      it.ukuran = 'L (Dewasa)';
    }
    html += 
      '<div class="order-item-card">' +
        '<div class="order-item-header">' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<span class="order-item-badge">' + (isMakloonMode ? 'Setelan #' : 'Baju #') + (i + 1) + '</span>' +
            '<strong style="font-size:12px;">' + (it.namaModel || (isMakloonMode ? 'Setelan Makloon' : 'Jersey Printing')) + '</strong>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;" onclick="duplicateOrderItem(' + i + ')" title="Duplikat baju ini">+ Duplikat</button>' +
            (window.currentOrderItems.length > 1 ? '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;color:#dc2626;" onclick="removeOrderItem(' + i + ')">✕ Hapus</button>' : '') +
          '</div>' +
        '</div>' +

        '<div style="display:grid;grid-template-columns:132px 1fr;gap:12px;margin-bottom:8px;">' +
          // 4 SLOT FOTO ITEM (DEPAN, BELAKANG, KERAH, BAWAH/CELANA)
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">' +
            renderOrderItemPhotoSlot(i, 'fotoDepan', 'inputItemPhotoD_' + i, 'Depan', '+ Depan', it.fotoDepan) +
            renderOrderItemPhotoSlot(i, 'fotoBelakang', 'inputItemPhotoB_' + i, 'Belakang', '+ Blk', it.fotoBelakang) +
            renderOrderItemPhotoSlot(i, 'fotoKerah', 'inputItemPhotoK_' + i, 'Kerah', '+ Kerah', it.fotoKerah) +
            renderOrderItemPhotoSlot(i, 'fotoBawah', 'inputItemPhotoW_' + i, 'Bawah/Cln', '+ Bawah', it.fotoBawah) +
          '</div>' +

          // FORM SPESIFIKASI BAJU / SETELAN INI
          '<div>' +
            (isMakloonMode ?
              '<div style="display:grid;grid-template-columns:1fr 1.1fr 1.3fr 0.7fr;gap:8px;margin-bottom:8px;">' +
                '<div>' +
                  '<label style="font-size:11px;font-weight:600;">Jenis Item *</label>' +
                  '<select class="select-control" style="width:100%;font-size:12px;" onchange="updateItemField(' + i + ', \'namaModel\', this.value)">' +
                    '<option value="Setelan"' + ((!it.namaModel || it.namaModel === 'Setelan' || it.namaModel === 'Setelan Makloon') ? ' selected' : '') + '>Setelan</option>' +
                    '<option value="Atasan Saja"' + (it.namaModel === 'Atasan Saja' ? ' selected' : '') + '>Atasan Saja</option>' +
                    '<option value="Celana Saja"' + (it.namaModel === 'Celana Saja' ? ' selected' : '') + '>Celana Saja</option>' +
                  '</select>' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:11px;font-weight:600;">Nama Bahan *</label>' +
                  '<input type="text" list="mklBahanSug_' + i + '" class="input-control" style="width:100%;font-size:12px;" value="' + (it.materialKain && it.materialKain !== '-' ? String(it.materialKain).replace(/"/g, '&quot;') : '') + '" placeholder="cth: Milano / Brazil" oninput="updateItemField(' + i + ', \'materialKain\', this.value)">' +
                  '<datalist id="mklBahanSug_' + i + '">' +
                    (typeof getAllPricelistMaterials === 'function' ? getAllPricelistMaterials() : []).concat(['Milano', 'Brazil', 'Serena', 'Kain Bawaan Klien']).filter(function(v, idx, arr) { return v && arr.indexOf(v) === idx; }).map(function(bm) {
                      return '<option value="' + String(bm).replace(/"/g, '&quot;') + '">';
                    }).join('') +
                  '</datalist>' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:11px;font-weight:600;">Ukuran / Size *</label>' +
                  '<div style="display:flex;gap:4px;">' +
                    '<select class="select-control" style="flex:1;font-size:12px;" onchange="handleOrderSizeGroupChange(' + i + ', this.value)">' +
                      '<option value="STANDAR"' + (isStdSize ? ' selected' : '') + '>Standar (XS-L)</option>' +
                      '<option value="XL (Dewasa)"' + (it.ukuran === 'XL (Dewasa)' ? ' selected' : '') + '>XL (Dewasa)</option>' +
                      '<option value="XXL (Dewasa)"' + (it.ukuran === 'XXL (Dewasa)' ? ' selected' : '') + '>XXL (Dewasa)</option>' +
                      '<option value="3XL (Dewasa)"' + (it.ukuran === '3XL (Dewasa)' ? ' selected' : '') + '>3XL (Dewasa)</option>' +
                      '<option value="4XL (Dewasa)"' + (it.ukuran === '4XL (Dewasa)' ? ' selected' : '') + '>4XL (Dewasa)</option>' +
                      '<option value="5XL (Dewasa)"' + (it.ukuran === '5XL (Dewasa)' ? ' selected' : '') + '>5XL (Dewasa)</option>' +
                      '<option value="Anak (2-4 Thn)"' + (it.ukuran === 'Anak (2-4 Thn)' ? ' selected' : '') + '>Anak (2-4 Thn)</option>' +
                      '<option value="Anak (5-7 Thn)"' + (it.ukuran === 'Anak (5-7 Thn)' ? ' selected' : '') + '>Anak (5-7 Thn)</option>' +
                      '<option value="Anak (8-12 Thn)"' + (it.ukuran === 'Anak (8-12 Thn)' ? ' selected' : '') + '>Anak (8-12 Thn)</option>' +
                      '<option value="Custom (LD/Pjg)"' + (it.ukuran === 'Custom (LD/Pjg)' ? ' selected' : '') + '>Custom (LD/Pjg)</option>' +
                    '</select>' +
                    (isStdSize ?
                      '<select class="select-control" style="width:68px;font-size:12px;font-weight:700;color:var(--primary);" onchange="updateItemField(' + i + ', \'ukuran\', this.value)" title="Pilih Size Pasti (XS / S / M / L)">' +
                        '<option value="XS (Dewasa)"' + (it.ukuran === 'XS (Dewasa)' ? ' selected' : '') + '>XS</option>' +
                        '<option value="S (Dewasa)"' + (it.ukuran === 'S (Dewasa)' ? ' selected' : '') + '>S</option>' +
                        '<option value="M (Dewasa)"' + (it.ukuran === 'M (Dewasa)' ? ' selected' : '') + '>M</option>' +
                        '<option value="L (Dewasa)"' + (it.ukuran === 'L (Dewasa)' ? ' selected' : '') + '>L</option>' +
                      '</select>' : '') +
                  '</div>' +
                '</div>' +
                '<div>' +
                  '<label style="font-size:11px;font-weight:600;">Qty (PCS) *</label>' +
                  '<input type="number" class="input-control" style="width:100%;font-size:12px;font-weight:700;text-align:center;" value="' + (it.totalPcs || 1) + '" min="1" oninput="updateItemField(' + i + ', \'totalPcs\', this.value)">' +
                '</div>' +
              '</div>' +
              (function() {
                var allKomps = ['Badan Depan', 'Belakang', 'Tangan', 'Kerah', 'Aplikasi'];
                var selKomps = Array.isArray(it.makloonKomponen) ? it.makloonKomponen : allKomps;
                var selLow = selKomps.map(function(k) { return String(k || '').trim().toLowerCase(); });
                return '<div style="margin-bottom:8px;">' +
                  '<label style="font-size:11px;font-weight:600;display:block;margin-bottom:4px;">🧩 Komponen Makloon (Penanda Print &amp; QC)</label>' +
                  '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
                    allKomps.map(function(cp) {
                      var chk = selLow.indexOf(cp.toLowerCase()) !== -1;
                      return '<label style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;font-size:11px;cursor:pointer;border:1px solid ' + (chk ? '#ea580c' : '#cbd5e1') + ';background:' + (chk ? '#fff7ed' : '#ffffff') + ';color:' + (chk ? '#c2410c' : '#334155') + ';font-weight:' + (chk ? '700' : '500') + ';">' +
                        '<input type="checkbox" ' + (chk ? 'checked ' : '') + 'onchange="toggleItemMakloonKomponen(' + i + ', \'' + cp + '\')" style="margin:0;cursor:pointer;">' +
                        '<span>' + cp + '</span>' +
                      '</label>';
                    }).join('') +
                  '</div>' +
                '</div>';
              })()
            :
            '<div style="display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:8px;margin-bottom:8px;">' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">Model Jersey (Sinkron Pricelist) *</label>' +
                '<select class="select-control" style="width:100%;font-size:12px;" onchange="updateItemField(' + i + ', \'namaModel\', this.value)">' +
                  buildPricelistModelOptions(it.namaModel) +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">Bahan Kain (Sinkron Pricelist) *</label>' +
                '<select class="select-control" style="width:100%;font-size:12px;" onchange="updateItemField(' + i + ', \'materialKain\', this.value)">' +
                  buildPricelistMaterialOptions(it.namaModel, it.materialKain) +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">Ukuran / Size *</label>' +
                '<div style="display:flex;gap:4px;">' +
                  '<select class="select-control" style="flex:1;font-size:12px;" onchange="handleOrderSizeGroupChange(' + i + ', this.value)">' +
                    '<option value="STANDAR"' + (isStdSize ? ' selected' : '') + '>Standar (XS-L)</option>' +
                    '<option value="XL (Dewasa)"' + (it.ukuran === 'XL (Dewasa)' ? ' selected' : '') + '>XL (Dewasa)</option>' +
                    '<option value="XXL (Dewasa)"' + (it.ukuran === 'XXL (Dewasa)' ? ' selected' : '') + '>XXL (Dewasa)</option>' +
                    '<option value="3XL (Dewasa)"' + (it.ukuran === '3XL (Dewasa)' ? ' selected' : '') + '>3XL (Dewasa)</option>' +
                    '<option value="4XL (Dewasa)"' + (it.ukuran === '4XL (Dewasa)' ? ' selected' : '') + '>4XL (Dewasa)</option>' +
                    '<option value="5XL (Dewasa)"' + (it.ukuran === '5XL (Dewasa)' ? ' selected' : '') + '>5XL (Dewasa)</option>' +
                    '<option value="Anak (2-4 Thn)"' + (it.ukuran === 'Anak (2-4 Thn)' ? ' selected' : '') + '>Anak (2-4 Thn)</option>' +
                    '<option value="Anak (5-7 Thn)"' + (it.ukuran === 'Anak (5-7 Thn)' ? ' selected' : '') + '>Anak (5-7 Thn)</option>' +
                    '<option value="Anak (8-12 Thn)"' + (it.ukuran === 'Anak (8-12 Thn)' ? ' selected' : '') + '>Anak (8-12 Thn)</option>' +
                    '<option value="Custom (LD/Pjg)"' + (it.ukuran === 'Custom (LD/Pjg)' ? ' selected' : '') + '>Custom (LD/Pjg)</option>' +
                  '</select>' +
                  (isStdSize ?
                    '<select class="select-control" style="width:72px;font-size:12px;font-weight:700;color:var(--primary);" onchange="updateItemField(' + i + ', \'ukuran\', this.value)" title="Pilih Size Pasti (XS / S / M / L)">' +
                      '<option value="XS (Dewasa)"' + (it.ukuran === 'XS (Dewasa)' ? ' selected' : '') + '>XS</option>' +
                      '<option value="S (Dewasa)"' + (it.ukuran === 'S (Dewasa)' ? ' selected' : '') + '>S</option>' +
                      '<option value="M (Dewasa)"' + (it.ukuran === 'M (Dewasa)' ? ' selected' : '') + '>M</option>' +
                      '<option value="L (Dewasa)"' + (it.ukuran === 'L (Dewasa)' ? ' selected' : '') + '>L</option>' +
                    '</select>' : '') +
                '</div>' +
              '</div>' +
            '</div>' +

            // ROW 2: NAMESET & LENGAN & QTY & HARGA
            '<div style="display:grid;grid-template-columns:1.4fr 0.8fr 0.9fr 0.7fr 1fr;gap:8px;margin-bottom:8px;">' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">Nama di Baju (Nameset)</label>' +
                '<input type="text" class="input-control" style="width:100%;font-size:12px;" value="' + (it.namaPemain || '').replace(/"/g, '&quot;') + '" placeholder="Contoh: BUDI (Kosongkan jika polos)" oninput="updateItemField(' + i + ', \'namaPemain\', this.value)">' +
              '</div>' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">No. Punggung</label>' +
                '<input type="text" class="input-control" style="width:100%;font-size:12px;" value="' + (it.noPunggung || '').replace(/"/g, '&quot;') + '" placeholder="10" oninput="updateItemField(' + i + ', \'noPunggung\', this.value)">' +
              '</div>' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">Lengan</label>' +
                '<select class="select-control" style="width:100%;font-size:12px;" onchange="updateItemField(' + i + ', \'lengan\', this.value)">' +
                  buildPricelistLenganOptions(it.lengan) +
                '</select>' +
              '</div>' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">Qty (PCS) *</label>' +
                '<input type="number" class="input-control" style="width:100%;font-size:12px;font-weight:700;text-align:center;" value="' + (it.totalPcs || 1) + '" min="1" oninput="updateItemField(' + i + ', \'totalPcs\', this.value)">' +
              '</div>' +
              '<div>' +
                '<label style="font-size:11px;font-weight:600;">Harga (Rp)</label>' +
                '<input type="number" id="itemHarga_' + i + '" class="input-control" style="width:100%;font-size:12px;" value="' + (it.harga || 125000) + '" min="0" oninput="updateItemField(' + i + ', \'harga\', this.value)">' +
              '</div>' +
            '</div>' +
            (function() {
              var addons = typeof getPricelistCustomAddons === 'function' ? getPricelistCustomAddons() : [];
              if (!addons.length) return '';
              var selectedLow = (Array.isArray(it.customAddons) ? it.customAddons : []).map(function(a) { return String(a || '').trim().toLowerCase(); });
              return '<div style="margin-bottom:8px;">' +
                '<label style="font-size:11px;font-weight:600;display:block;margin-bottom:4px;">✨ Custom / Aksesoris Tambahan (Opsional)</label>' +
                '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
                  addons.map(function(ad) {
                    var isChecked = selectedLow.indexOf(ad.name.toLowerCase()) !== -1;
                    var safeName = ad.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
                    var priceTxt = ad.harga === 0 ? 'Gratis' : ((ad.harga > 0 ? '+Rp ' : '-Rp ') + Math.abs(ad.harga).toLocaleString('id-ID'));
                    return '<label style="display:inline-flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;font-size:11px;cursor:pointer;border:1px solid ' + (isChecked ? '#6366f1' : '#cbd5e1') + ';background:' + (isChecked ? '#eef2ff' : '#ffffff') + ';color:' + (isChecked ? '#4338ca' : '#334155') + ';font-weight:' + (isChecked ? '700' : '500') + ';">' +
                      '<input type="checkbox" ' + (isChecked ? 'checked ' : '') + 'onchange="toggleItemCustomAddon(' + i + ', \'' + safeName + '\')" style="margin:0;cursor:pointer;">' +
                      '<span>' + ad.name + ' <span style="opacity:0.8;">(' + priceTxt + ')</span></span>' +
                    '</label>';
                  }).join('') +
                '</div>' +
              '</div>';
            })()) +
            // ROW 3: CATATAN KHUSUS BAJU INI
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Catatan Baju #' + (i + 1) + ' (Opsional)</label>' +
              '<input type="text" class="input-control" style="width:100%;font-size:12px;" value="' + (it.catatan || '').replace(/"/g, '&quot;') + '" placeholder="Contoh: Kerah rib hitam, pasang logo dada kiri, lengan kasih list..." oninput="updateItemField(' + i + ', \'catatan\', this.value)">' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
  }

  box.innerHTML = html;
  recalcOrderTotals();
}

function addOrderItem() {
  var validModels = (typeof getPricelistModels === 'function') ? getPricelistModels() : [];
  var defModel = validModels.length > 0 ? validModels[0] : 'Jersey Print Depan';
  var validMats = (typeof getPricelistMaterialsForModel === 'function') ? getPricelistMaterialsForModel(defModel) : ['Milano'];
  var headerMat = document.getElementById('ordMaterialKain') ? document.getElementById('ordMaterialKain').value : '';
  var defMaterial = (headerMat && validMats.indexOf(headerMat) !== -1) ? headerMat : (validMats.indexOf('Milano') !== -1 ? 'Milano' : validMats[0]);
  var defHarga = (typeof computeAutoPricelistPrice === 'function') ? (computeAutoPricelistPrice(defModel, defMaterial, 'L (Dewasa)') || 125000) : 125000;
  window.currentOrderItems.push({
    id: Date.now() + Math.random(),
    namaModel: defModel,
    materialKain: defMaterial,
    ukuran: 'L (Dewasa)',
    lengan: 'Pendek',
    namaPemain: '',
    noPunggung: '',
    harga: defHarga,
    totalPcs: 1,
    fotoDepan: '',
    fotoBelakang: '',
    fotoKerah: '',
    fotoBawah: '',
    catatan: ''
  });
  renderOrderItemsList();
}

function duplicateOrderItem(idx) {
  var orig = window.currentOrderItems[idx];
  if (!orig) return;
  var cloned = JSON.parse(JSON.stringify(orig));
  cloned.id = Date.now() + Math.random();
  cloned.namaPemain = '';
  cloned.noPunggung = '';
  window.currentOrderItems.splice(idx + 1, 0, cloned);
  renderOrderItemsList();
}

function removeOrderItem(idx) {
  if (window.currentOrderItems.length <= 1) return;
  window.currentOrderItems.splice(idx, 1);
  renderOrderItemsList();
}

function handleOrderSizeGroupChange(idx, groupVal) {
  var it = window.currentOrderItems[idx];
  if (!it) return;
  if (groupVal === 'STANDAR') {
    var stdList = ['XS (Dewasa)', 'S (Dewasa)', 'M (Dewasa)', 'L (Dewasa)'];
    if (stdList.indexOf(it.ukuran) === -1) {
      it.ukuran = 'L (Dewasa)';
    }
  } else {
    it.ukuran = groupVal;
  }
  if (typeof computeAutoPricelistPrice === 'function') {
    var autoHarga = computeAutoPricelistPrice(it.namaModel, it.materialKain, it.ukuran);
    if (autoHarga > 0) it.harga = autoHarga;
  }
  renderOrderItemsList();
}

function updateItemField(idx, field, val, skipRender) {
  var it = window.currentOrderItems[idx];
  if (!it) return;
  if (field === 'harga') {
    it[field] = parseFloat(val) || 0;
    recalcOrderTotals();
  } else if (field === 'totalPcs') {
    it[field] = Math.max(1, parseInt(val, 10) || 1);
    recalcOrderTotals();
  } else {
    it[field] = val;
    if (field === 'namaModel' && typeof getPricelistMaterialsForModel === 'function') {
      var validMats = getPricelistMaterialsForModel(it.namaModel);
      if (validMats.length > 0 && validMats.indexOf(it.materialKain) === -1) {
        it.materialKain = validMats[0];
      }
    }
    if (field === 'namaModel' || field === 'materialKain' || field === 'ukuran' || field === 'lengan') {
      if (typeof computeAutoPricelistPrice === 'function') {
        var autoHarga = computeAutoPricelistPrice(it.namaModel, it.materialKain, it.ukuran, null, it.lengan, it.customAddons);
        if (autoHarga > 0) {
          it.harga = autoHarga;
        }
      }
      if (skipRender) {
        var elH = document.getElementById('itemHarga_' + idx);
        if (elH) elH.value = it.harga;
        recalcOrderTotals();
      } else {
        renderOrderItemsList();
      }
    }
  }
}

function renderOrderItemPhotoSlot(idx, slot, inputId, label, plusText, imgUrl) {
  return '<div>' +
    '<div style="font-size:10px;color:var(--text-muted);margin-bottom:2px;text-align:center;">' + label + '</div>' +
    '<div class="order-item-photo-preview" onclick="document.getElementById(\'' + inputId + '\').click()">' +
      (imgUrl
        ? '<img src="' + imgUrl + '">' +
          '<button type="button" onclick="removeItemPhoto(event, ' + idx + ', \'' + slot + '\', \'' + inputId + '\')" title="Hapus gambar" ' +
          'style="position:absolute;top:2px;right:2px;width:18px;height:18px;border-radius:50%;border:none;background:rgba(220,38,38,0.92);color:#fff;font-size:11px;font-weight:800;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;box-shadow:0 1px 3px rgba(0,0,0,0.3);">✕</button>'
        : '<span style="font-size:10px;color:var(--primary);font-weight:700;">' + plusText + '</span>') +
    '</div>' +
    '<input type="file" id="' + inputId + '" accept="image/*" style="display:none;" onchange="handleItemPhotoSelect(event, ' + idx + ', \'' + slot + '\')">' +
  '</div>';
}

function removeItemPhoto(event, idx, slot, inputId) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  if (window.currentOrderItems && window.currentOrderItems[idx]) {
    window.currentOrderItems[idx][slot] = '';
  }
  var inp = inputId ? document.getElementById(inputId) : null;
  if (inp) inp.value = '';
  renderOrderItemsList();
}

function compressOrderPhotoDataUrl_(dataUrl, callback) {
  var img = new Image();
  img.onload = function() {
    try {
      var maxDim = 1000;
      var w = img.width || 1000;
      var h = img.height || 1000;
      if (w > maxDim || h > maxDim) {
        if (w >= h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
      }
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      var out = canvas.toDataURL('image/jpeg', 0.78);
      callback((out && out.length < dataUrl.length) ? out : dataUrl);
    } catch (err) {
      callback(dataUrl);
    }
  };
  img.onerror = function() { callback(dataUrl); };
  img.src = dataUrl;
}

function handleItemPhotoSelect(event, idx, slot) {
  var inputEl = event.target;
  var file = inputEl.files[0];
  if (!file) return;

  if (file.size > 5242880) {
    showToast('Ukuran gambar terlalu besar (' + (file.size / 1048576).toFixed(2) + ' MB). Maksimal 5 MB per foto!', 'error');
    inputEl.value = '';
    return;
  }

  var reader = new FileReader();
  reader.onload = function(e) {
    compressOrderPhotoDataUrl_(e.target.result, function(compressedUrl) {
      if (window.currentOrderItems[idx]) {
        window.currentOrderItems[idx][slot] = compressedUrl;
        inputEl.value = '';
        renderOrderItemsList();
      }
    });
  };
  reader.readAsDataURL(file);
}

function showCustomerDropdown(query) {
  var dd = document.getElementById('customerCustomDropdown');
  if (!dd) return;
  var list = window.customerMasterList || [];
  var q = String(query || '').toLowerCase().trim();
  var matches = q
    ? list.filter(function(c) {
        return String(c.namaPelanggan || '').toLowerCase().indexOf(q) !== -1 ||
               String(c.nomorWa || '').toLowerCase().indexOf(q) !== -1;
      })
    : list;

  if (matches.length === 0) {
    dd.style.display = 'none';
    return;
  }

  dd.innerHTML = matches.slice(0, 30).map(function(c) {
    var safeNama = String(c.namaPelanggan || '').replace(/'/g, "\\'");
    return '<div onmousedown="selectCustomerFromDropdown(\'' + safeNama + '\')" ' +
      'onmouseover="this.style.background=\'#f5f3ff\'" onmouseout="this.style.background=\'#ffffff\'" ' +
      'style="padding:8px 12px;cursor:pointer;background:#ffffff;border-bottom:1px solid #f1f5f9;display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
        '<div>' +
          '<div style="font-size:12.5px;font-weight:700;color:#0f172a;">' + c.namaPelanggan + '</div>' +
          '<div style="font-size:11px;color:#64748b;">' + (c.nomorWa || '-') + ' • ' + (c.totalOrder || 1) + 'x Order</div>' +
        '</div>' +
        '<span style="font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:#ede9fe;color:#6d28d9;">' + (c.platformUtama || 'Direct') + '</span>' +
      '</div>';
  }).join('');
  dd.style.display = 'block';
}

function selectCustomerFromDropdown(nama) {
  var inp = document.getElementById('ordPelanggan');
  if (inp) inp.value = nama;
  handleCustomerSelect(nama);
  hideCustomerDropdown();
}

function hideCustomerDropdown() {
  var dd = document.getElementById('customerCustomDropdown');
  if (dd) dd.style.display = 'none';
}

function handleCustomerSelect(val) {
  if (!window.customerMasterList || !val) return;
  var cust = window.customerMasterList.find(function(c) {
    return c.namaPelanggan.toLowerCase() === val.toLowerCase().trim();
  });
  if (cust) {
    var elWa = document.getElementById('ordNoWa');
    var elPlat = document.getElementById('ordPlatform');
    if (elWa) elWa.value = cust.nomorWa;
    if (elPlat && cust.platformUtama) elPlat.value = cust.platformUtama;
    showToast('Data pelanggan langganan otomatis terisi!', 'success');
  }
}

function updateDefaultMaterial(val) {
  for (var i = 0; i < window.currentOrderItems.length; i++) {
    window.currentOrderItems[i].materialKain = val;
  }
  if (typeof recalcAllItemsFromPricelist === 'function') recalcAllItemsFromPricelist();
  renderOrderItemsList();
}

function recalcOrderTotals() {
  var totalQty = 0;
  var subtotal = 0;
  for (var i = 0; i < window.currentOrderItems.length; i++) {
    var it = window.currentOrderItems[i];
    var q = parseInt(it.totalPcs, 10) || 1;
    var h = parseFloat(it.harga) || 0;
    totalQty += q;
    subtotal += (q * h);
  }

  var mpFee = parseFloat(document.getElementById('ordBiayaAdminMp') ? document.getElementById('ordBiayaAdminMp').value : 0) || 0;
  var totalNet = Math.max(0, subtotal - mpFee);

  var elPcs = document.getElementById('ordTotalPcs');
  var elDisp = document.getElementById('ordTotalTagihanDisp');
  if (elPcs) elPcs.value = totalQty;
  if (elDisp) elDisp.value = 'Rp ' + totalNet.toLocaleString('id-ID');
}

function handleSaveOrder(e, tipeOrder, editOrderId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveOrderSubmit');

  var defMaterial = document.getElementById('ordMaterialKain') ? document.getElementById('ordMaterialKain').value : 'Milano';
  var mpFee = parseFloat(document.getElementById('ordBiayaAdminMp') ? document.getElementById('ordBiayaAdminMp').value : 0) || 0;

  var itemsPayload = [];
  var namesetsPayload = [];
  var catatanSummary = [];
  var totalQty = 0;
  var subtotal = 0;

  var isMakloonSave = (tipeOrder === 'Makloon');
  var seenPhotoRefs = {};
  var photoRefCounter = 0;
  var packPhotoSlot_ = function(val) {
    if (!val || val.indexOf('data:') !== 0) return { b64: '', ref: '' };
    var key = val.length + ':' + val.slice(0, 80) + ':' + val.slice(-80);
    if (seenPhotoRefs[key]) {
      return { b64: '@REF:' + seenPhotoRefs[key], ref: '' };
    }
    photoRefCounter++;
    var newRef = 'P' + photoRefCounter;
    seenPhotoRefs[key] = newRef;
    return { b64: val, ref: newRef };
  };
  for (var i = 0; i < window.currentOrderItems.length; i++) {
    var it = window.currentOrderItems[i];
    var q = Math.max(1, parseInt(it.totalPcs, 10) || 1);
    var h = isMakloonSave ? 0 : (parseFloat(it.harga) || 0);
    var cleanCat = String(it.catatan || '').replace(/\[(?:Custom|Komponen):\s*[^\]]*\]\s*/gi, '').trim();
    var kompPrefix = (isMakloonSave && Array.isArray(it.makloonKomponen) && it.makloonKomponen.length > 0)
      ? ('[Komponen: ' + it.makloonKomponen.join(', ') + ']')
      : '';
    var customPrefix = (!isMakloonSave && Array.isArray(it.customAddons) && it.customAddons.length > 0)
      ? ('[Custom: ' + it.customAddons.join(', ') + ']')
      : '';
    var cItm = [kompPrefix, customPrefix, cleanCat].filter(Boolean).join(' ').trim();
    totalQty += q;
    subtotal += (q * h);
    if (cItm) {
      catatanSummary.push((isMakloonSave ? 'Setelan #' : 'Baju #') + (i + 1) + ' (' + (isMakloonSave ? (it.ukuran || 'Size') : (it.namaModel || 'Jersey')) + ', ' + q + ' pcs): ' + cItm);
    }

    var pkDepan = packPhotoSlot_(it.fotoDepan);
    var pkBelakang = packPhotoSlot_(it.fotoBelakang);
    var pkKerah = packPhotoSlot_(it.fotoKerah);
    var pkBawah = packPhotoSlot_(it.fotoBawah);
    itemsPayload.push({
      namaModel: isMakloonSave ? (it.namaModel || 'Setelan') : (it.namaModel || 'Setelan Jersey Tim Pro'),
      materialKain: isMakloonSave ? (String(it.materialKain || '').trim() || '-') : (it.materialKain || defMaterial),
      modelLengan: isMakloonSave ? '-' : (it.lengan || 'Pendek'),
      modelKerah: isMakloonSave ? '-' : 'V-Neck Kerah Belah',
      totalPcs: q,
      hargaSatuan: h,
      ukuran: it.ukuran || 'L (Dewasa)',
      namaPemain: it.namaPemain || '',
      noPunggung: it.noPunggung || '',
      fotoDepan: (it.fotoDepan && it.fotoDepan.indexOf('data:') !== 0) ? it.fotoDepan : '',
      fotoBelakang: (it.fotoBelakang && it.fotoBelakang.indexOf('data:') !== 0) ? it.fotoBelakang : '',
      fotoKerah: (it.fotoKerah && it.fotoKerah.indexOf('data:') !== 0) ? it.fotoKerah : '',
      fotoBawah: (it.fotoBawah && it.fotoBawah.indexOf('data:') !== 0) ? it.fotoBawah : '',
      fotoDepanBase64: pkDepan.b64,
      fotoDepanRef: pkDepan.ref,
      fotoBelakangBase64: pkBelakang.b64,
      fotoBelakangRef: pkBelakang.ref,
      fotoKerahBase64: pkKerah.b64,
      fotoKerahRef: pkKerah.ref,
      fotoBawahBase64: pkBawah.b64,
      fotoBawahRef: pkBawah.ref,
      catatanItem: cItm
    });

    if (it.namaPemain || it.noPunggung) {
      namesetsPayload.push({
        namaPemain: it.namaPemain || '',
        nomorPunggung: it.noPunggung || '',
        ukuran: it.ukuran || 'L (Dewasa)',
        keterangan: it.namaModel || '-'
      });
    }
  }

  var payload = {
    orderId: editOrderId || undefined,
    tipeOrder: tipeOrder,
    namaPelanggan: document.getElementById('ordPelanggan').value,
    nomorWa: document.getElementById('ordNoWa').value,
    namaModel: itemsPayload.length > 0 ? itemsPayload[0].namaModel : 'Jersey Printing Sublim',
    materialKain: defMaterial,
    platform: isMakloonSave ? 'Makloon' : (document.getElementById('ordPlatform') ? document.getElementById('ordPlatform').value : 'Direct'),
    akunToko: document.getElementById('ordAkunToko') ? document.getElementById('ordAkunToko').value : (document.getElementById('ordNamaPo') ? (document.getElementById('ordNamaPo').value.trim() || '-') : '-'),
    nomorMarketplace: document.getElementById('ordNoMp') ? document.getElementById('ordNoMp').value : '-',
    sumberPesanan: isMakloonSave ? (document.getElementById('ordJenisPesanan') ? document.getElementById('ordJenisPesanan').value : 'Print + Press') : (document.getElementById('ordSumber') ? document.getElementById('ordSumber').value : 'Direct'),
    jenisPesanan: document.getElementById('ordJenisPesanan') ? document.getElementById('ordJenisPesanan').value : 'Full Order',
    totalPcs: totalQty,
    hargaKotor: subtotal,
    biayaAdminMarketplace: mpFee,
    deadline: document.getElementById('ordDeadline').value,
    catatan: catatanSummary.length > 0 ? catatanSummary.join(' | ') : '-',
    items: itemsPayload,
    namesets: namesetsPayload,
    fotoDepanBase64: itemsPayload.length > 0 ? itemsPayload[0].fotoDepanBase64 : '',
    fotoBelakangBase64: itemsPayload.length > 0 ? itemsPayload[0].fotoBelakangBase64 : ''
  };

  callBackend('apiSaveOrder', payload, btn).then(function(res) {
    window._lastSyncOrderRev = null;
    if (typeof hideNewOrderRefreshBanner === 'function') hideNewOrderRefreshBanner();
    showToast(res.message, 'success');
    closeModal();
    if (appState.currentTab === 'worksheet') {
      loadProductionWorksheetView(document.getElementById('viewContainer'));
    } else {
      loadOrdersView(document.getElementById('viewContainer'), tipeOrder);
    }
  });
}

// Payment Modal (Dengan Riwayat Pembayaran, Revisi/Hapus Owner/Admin, & Peringatan Kelebihan Bayar)
function openPaymentModal(orderId, noOrder, sisa) {
  window._activePaymentModal = { orderId: orderId, noOrder: noOrder, sisa: parseFloat(sisa) || 0, payments: [] };
  var sisaNum = parseFloat(sisa) || 0;
  var sisaLabel = sisaNum < 0
    ? ('<strong style="color:#dc2626;">Kelebihan Bayar Rp ' + Math.abs(sisaNum).toLocaleString('id-ID') + ' (Sisa -Rp ' + Math.abs(sisaNum).toLocaleString('id-ID') + ')</strong>')
    : ('<strong style="color:' + (sisaNum === 0 ? '#16a34a' : '#dc2626') + ';">Rp ' + sisaNum.toLocaleString('id-ID') + '</strong>');

  var content = 
    '<div class="modal-card" style="max-width:620px;width:96vw;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">Kelola &amp; Catat Pembayaran Order</h3>' +
          '<small style="color:var(--text-muted);">No. Order: <strong>' + noOrder + '</strong></small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body" style="max-height:78vh;overflow-y:auto;">' +
        '<div id="paymentSummaryStats" style="background:#f8fafc;border:1px solid var(--border-color);border-radius:10px;padding:10px 14px;margin-bottom:14px;font-size:13px;">' +
          'Sisa Tagihan: ' + sisaLabel +
        '</div>' +
        '<div style="margin-bottom:16px;">' +
          '<div style="font-size:12px;font-weight:700;color:var(--text-main);margin-bottom:6px;">Riwayat Pembayaran Tercatat</div>' +
          '<div id="paymentModalHistoryBox" style="border:1px solid var(--border-color);border-radius:10px;background:#fff;padding:10px;font-size:12px;color:var(--text-muted);">' +
            '<span class="spinner"></span> Memuat riwayat pembayaran...' +
          '</div>' +
        '</div>' +
        '<form id="formPayment" onsubmit="handleSavePayment(event, \'' + orderId + '\')" style="border-top:1px solid var(--border-color);padding-top:14px;">' +
          '<div style="font-size:12px;font-weight:700;color:var(--primary);margin-bottom:10px;">+ Catat Pembayaran Baru</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Tahap Pembayaran</label>' +
              '<select id="payTahap" class="select-control" style="width:100%;">' +
                '<option value="DP">Uang Muka (DP)</option>' +
                '<option value="Pelunasan">Pelunasan</option>' +
                '<option value="Cicilan 2">Pembayaran Bertahap</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Metode Pembayaran</label>' +
              '<select id="payMetode" class="select-control" style="width:100%;">' +
                '<option value="Transfer Bank">Transfer Bank</option>' +
                '<option value="Tunai / Cash">Tunai / Cash</option>' +
                '<option value="QRIS">QRIS</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Nominal Dibayar (Rp) *</label>' +
            '<input type="number" id="payNominal" class="input-control" style="width:100%;" min="1" required value="' + (sisaNum > 0 ? sisaNum : '') + '">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Tutup</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSavePaySubmit">Simpan Pembayaran</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';

  openModal(content);
  loadPaymentModalDetails(orderId, noOrder);
}

function loadPaymentModalDetails(orderId, noOrder) {
  callBackend('apiGetOrderDetails', orderId).then(function(res) {
    if (!res || !res.order) return;
    var ord = res.order;
    var pays = Array.isArray(res.payments) ? res.payments : [];
    window._activePaymentModal = {
      orderId: ord.orderId || orderId,
      noOrder: ord.nomorOrder || noOrder,
      sisa: parseFloat(ord.sisaTagihan) || 0,
      totalTagihan: parseFloat(ord.totalTagihan) || 0,
      totalBayar: parseFloat(ord.totalBayar) || 0,
      payments: pays
    };

    var statsEl = document.getElementById('paymentSummaryStats');
    if (statsEl) {
      var totTag = parseFloat(ord.totalTagihan) || 0;
      var totByr = parseFloat(ord.totalBayar) || 0;
      var sisaNow = parseFloat(ord.sisaTagihan) || 0;
      statsEl.innerHTML =
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center;">' +
          '<div><div style="font-size:10.5px;color:var(--text-muted);">Total Tagihan</div><strong>Rp ' + totTag.toLocaleString('id-ID') + '</strong></div>' +
          '<div><div style="font-size:10.5px;color:var(--text-muted);">Sudah Masuk</div><strong style="color:#16a34a;">Rp ' + totByr.toLocaleString('id-ID') + '</strong></div>' +
          '<div><div style="font-size:10.5px;color:var(--text-muted);">' + (sisaNow < 0 ? 'Kelebihan Bayar' : 'Sisa Tagihan') + '</div>' +
            '<strong style="color:' + (sisaNow === 0 ? '#16a34a' : '#dc2626') + ';">' + (sisaNow < 0 ? ('-Rp ' + Math.abs(sisaNow).toLocaleString('id-ID')) : ('Rp ' + sisaNow.toLocaleString('id-ID'))) + '</strong>' +
          '</div>' +
        '</div>';
    }
    var nomInp = document.getElementById('payNominal');
    if (nomInp && (!nomInp.value || parseFloat(nomInp.value) <= 0)) {
      nomInp.value = (parseFloat(ord.sisaTagihan) || 0) > 0 ? parseFloat(ord.sisaTagihan) : '';
    }
    renderPaymentModalHistory();
  });
}

function renderPaymentModalHistory(editingPaymentId) {
  var box = document.getElementById('paymentModalHistoryBox');
  var ctx = window._activePaymentModal;
  if (!box || !ctx) return;
  var pays = ctx.payments || [];
  var canManage = getStagePermissions().canSeeFinance;

  if (pays.length === 0) {
    box.innerHTML = '<div style="text-align:center;padding:12px;color:var(--text-muted);">Belum ada riwayat pembayaran tercatat untuk order ini.</div>';
    return;
  }

  box.innerHTML = pays.map(function(p) {
    var safeId = String(p.paymentId || '').replace(/'/g, "\\'");
    var safeNo = String(p.nomorPayment || '-').replace(/'/g, "\\'");
    if (editingPaymentId && editingPaymentId === p.paymentId && canManage) {
      return '<div style="padding:10px;border:1px solid #c4b5fd;background:#faf5ff;border-radius:8px;margin-bottom:8px;">' +
        '<div style="font-size:11px;font-weight:700;color:var(--primary);margin-bottom:8px;">Edit Pembayaran ' + (p.nomorPayment || '') + '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:8px;">' +
          '<div><label style="font-size:10.5px;font-weight:600;display:block;">Tanggal</label><input type="date" id="editPayTgl_' + p.paymentId + '" class="input-control" style="width:100%;font-size:12px;padding:4px 6px;" value="' + String(p.tanggal || '').slice(0, 10) + '"></div>' +
          '<div><label style="font-size:10.5px;font-weight:600;display:block;">Nominal (Rp)</label><input type="number" id="editPayNom_' + p.paymentId + '" class="input-control" style="width:100%;font-size:12px;padding:4px 6px;" min="1" value="' + (parseFloat(p.nominal) || 0) + '"></div>' +
          '<div><label style="font-size:10.5px;font-weight:600;display:block;">Tahap</label><select id="editPayTahap_' + p.paymentId + '" class="select-control" style="width:100%;font-size:12px;padding:4px 6px;">' +
            ['DP', 'Pelunasan', 'Cicilan 2'].map(function(opt) {
              return '<option value="' + opt + '"' + (p.tahap === opt ? ' selected' : '') + '>' + opt + '</option>';
            }).join('') +
            (p.tahap && ['DP', 'Pelunasan', 'Cicilan 2'].indexOf(p.tahap) === -1 ? '<option value="' + p.tahap + '" selected>' + p.tahap + '</option>' : '') +
          '</select></div>' +
          '<div><label style="font-size:10.5px;font-weight:600;display:block;">Metode</label><select id="editPayMet_' + p.paymentId + '" class="select-control" style="width:100%;font-size:12px;padding:4px 6px;">' +
            ['Transfer Bank', 'Tunai / Cash', 'QRIS'].map(function(opt) {
              return '<option value="' + opt + '"' + (p.metode === opt ? ' selected' : '') + '>' + opt + '</option>';
            }).join('') +
            (p.metode && ['Transfer Bank', 'Tunai / Cash', 'QRIS'].indexOf(p.metode) === -1 ? '<option value="' + p.metode + '" selected>' + p.metode + '</option>' : '') +
          '</select></div>' +
        '</div>' +
        '<div style="display:flex;justify-content:flex-end;gap:6px;">' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="renderPaymentModalHistory()">Batal</button>' +
          '<button type="button" class="btn btn-primary btn-sm" onclick="saveEditOrderPayment(this, \'' + safeId + '\')">Simpan Revisi</button>' +
        '</div>' +
      '</div>';
    }

    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 6px;border-bottom:1px solid #f1f5f9;">' +
      '<div>' +
        '<div style="color:var(--text-main);font-weight:700;">' + (p.nomorPayment || '-') + ' • <span style="color:#16a34a;">Rp ' + (parseFloat(p.nominal) || 0).toLocaleString('id-ID') + '</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);">' + (p.tanggal || '-') + ' • ' + (p.tahap || '-') + ' • ' + (p.metode || '-') + ' • Oleh: ' + (p.createdBy || '-') + '</div>' +
      '</div>' +
      (canManage
        ? '<div style="display:flex;gap:4px;flex-shrink:0;">' +
            '<button type="button" class="btn btn-secondary btn-sm" style="color:#2563eb;padding:3px 8px;font-size:11px;" onclick="renderPaymentModalHistory(\'' + safeId + '\')">✏️ Edit</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;padding:3px 8px;font-size:11px;" onclick="deleteOrderPaymentRow(this, \'' + safeId + '\', \'' + safeNo + '\', ' + (parseFloat(p.nominal) || 0) + ')">🗑️ Hapus</button>' +
          '</div>'
        : '') +
    '</div>';
  }).join('');
}

function saveEditOrderPayment(btn, paymentId) {
  var ctx = window._activePaymentModal;
  if (!ctx) return;
  var nominal = parseFloat(document.getElementById('editPayNom_' + paymentId).value) || 0;
  if (nominal <= 0) {
    showToast('Nominal pembayaran harus lebih dari 0!', 'error');
    return;
  }
  var payload = {
    paymentId: paymentId,
    tanggal: document.getElementById('editPayTgl_' + paymentId).value,
    nominal: nominal,
    tahap: document.getElementById('editPayTahap_' + paymentId).value,
    metode: document.getElementById('editPayMet_' + paymentId).value
  };
  callBackend('apiUpdateOrderPayment', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    loadPaymentModalDetails(ctx.orderId, ctx.noOrder);
    renderActiveView(appState.currentTab);
  });
}

function deleteOrderPaymentRow(btn, paymentId, noPayment, nominal) {
  var ctx = window._activePaymentModal;
  if (!ctx) return;
  if (!confirm('Hapus riwayat pembayaran ' + noPayment + ' sebesar Rp ' + (Number(nominal) || 0).toLocaleString('id-ID') + '?\nTotal bayar, sisa tagihan order, dan buku kas Keuangan akan disesuaikan otomatis.')) return;
  callBackend('apiDeleteOrderPayment', { paymentId: paymentId }, btn).then(function(res) {
    showToast(res.message, 'success');
    loadPaymentModalDetails(ctx.orderId, ctx.noOrder);
    renderActiveView(appState.currentTab);
  });
}

function handleSavePayment(e, orderId) {
  e.preventDefault();
  var btn = document.getElementById('btnSavePaySubmit');
  var nominal = parseFloat(document.getElementById('payNominal').value) || 0;
  var ctx = window._activePaymentModal;
  if (ctx && typeof ctx.sisa === 'number') {
    if (ctx.sisa <= 0) {
      if (!confirm('Order ini sudah lunas / tidak punya sisa tagihan (Sisa: Rp ' + ctx.sisa.toLocaleString('id-ID') + ').\nYakin tetap tambah pembayaran Rp ' + nominal.toLocaleString('id-ID') + '?')) return;
    } else if (nominal > ctx.sisa) {
      if (!confirm('Nominal Rp ' + nominal.toLocaleString('id-ID') + ' melebihi sisa tagihan Rp ' + ctx.sisa.toLocaleString('id-ID') + '!\nLanjutkan simpan?')) return;
    }
  }
  var payload = {
    orderId: orderId,
    tahapBayar: document.getElementById('payTahap').value,
    metodeBayar: document.getElementById('payMetode').value,
    nominal: nominal
  };

  callBackend('apiSavePayment', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    renderActiveView(appState.currentTab);
  });
}

// ============================================================================
// ORDER DETAIL & GOOGLE DRIVE PHOTO UPLOAD (4 SISI JERSEY)
// ============================================================================
function openOrderDetailModal(orderId, nomorOrder) {
  var fallbackOrd = (window.rawFloorOrders || []).find(function(x) { 
    return (orderId && x.orderId === orderId) || 
           (nomorOrder && x.nomorOrder === nomorOrder) || 
           (orderId && x.nomorOrder === orderId); 
  });
  var targetId = (fallbackOrd && (fallbackOrd.orderId || fallbackOrd.nomorOrder)) || orderId || nomorOrder;
  window._activeOrderDetailModal = {
    orderId: (fallbackOrd && fallbackOrd.orderId) || orderId || targetId,
    nomorOrder: (fallbackOrd && fallbackOrd.nomorOrder) || nomorOrder || targetId
  };

  // Tampilkan data lokal langsung tanpa jeda (Zero Freeze & Zero Lag)
  if (fallbackOrd) {
    renderOrderDetailContent({
      order: fallbackOrd,
      items: (fallbackOrd.allItems && fallbackOrd.allItems.length > 0) ? fallbackOrd.allItems : [fallbackOrd.itemDetail || {}],
      namesets: fallbackOrd.firstNameset ? [fallbackOrd.firstNameset] : []
    });
  } else {
    openModal(
      '<div class="modal-card" style="max-width:850px;">' +
        '<div class="modal-body" style="text-align:center;padding:36px;">' +
          '<div class="spinner" style="margin:0 auto 12px;"></div>' +
          '<p style="color:var(--text-muted);">Memuat detail pesanan dari server...</p>' +
        '</div>' +
      '</div>'
    );
  }

  // Sinkronisasi data live dari backend secara seamless
  var reqStartedAt = Date.now();
  callBackend('apiGetOrderDetails', targetId).then(function(res) {
    if (!window._activeOrderDetailModal) return;
    if (window._itemToggleInFlightCount > 0) return;
    if (window._lastLocalStageMutationAt && window._lastLocalStageMutationAt > reqStartedAt) return;
    if (res && (res.orderId || res.nomorOrder || res.order)) {
      var ordData = res.order || res;
      var itemList = (res.items && res.items.length > 0) ? res.items : ((fallbackOrd && fallbackOrd.allItems) ? fallbackOrd.allItems : [ordData.itemDetail || {}]);
      var namesetList = res.namesets || (res.order ? res.order.namesets : []) || [];
      renderOrderDetailContent({
        order: ordData,
        items: itemList,
        namesets: namesetList
      });
    }
  }).catch(function(err) {
    console.warn('Backend order detail sync note:', err);
    if (!fallbackOrd) {
      showToast('Gagal memuat detail pesanan: ' + (err.message || err), 'error');
      closeModal();
    }
  });
}

function renderOrderDetailContent(res) {
    var rawOrd = res.order || res || {};
    var isArr = Array.isArray(rawOrd);
    var ordId = isArr ? rawOrd[0] : (rawOrd.orderId || rawOrd.id || '');
    var noOrder = isArr ? rawOrd[1] : (rawOrd.nomorOrder || rawOrd.noOrder || ordId || '-');
    window._activeOrderDetailModal = { orderId: ordId, nomorOrder: noOrder };
    var tipeOrder = isArr ? rawOrd[2] : (rawOrd.tipeOrder || rawOrd.tipe || 'Online');
    var tglOrder = isArr ? rawOrd[3] : (rawOrd.tanggalOrder || rawOrd.tanggal || '-');
    var namaPelanggan = isArr ? rawOrd[4] : (rawOrd.namaPelanggan || rawOrd.customer || rawOrd.pelanggan || '-');
    var nomorWa = isArr ? rawOrd[5] : (rawOrd.nomorWa || rawOrd.phone || rawOrd.telepon || '-');
    var totalPcs = isArr ? (parseInt(rawOrd[11], 10) || 1) : (rawOrd.totalPcs !== undefined ? rawOrd.totalPcs : ((res.items && res.items.length) || 1));
    var totalTagihan = isArr ? (parseFloat(rawOrd[16]) || 0) : (rawOrd.totalTagihan !== undefined ? rawOrd.totalTagihan : (rawOrd.tagihan || 0));
    var sisaTagihan = isArr ? (parseFloat(rawOrd[18]) || 0) : (rawOrd.sisaTagihan !== undefined ? rawOrd.sisaTagihan : (rawOrd.sisa || 0));
    var statusOrder = isArr ? (rawOrd[20] || 'Diproses') : (rawOrd.statusOrder || rawOrd.status || 'Diproses');

    var rawItems = res.items || (rawOrd && rawOrd.allItems) || [];
    var items = (rawItems.length > 0) ? rawItems : [rawOrd.itemDetail || {}];
    var namesets = res.namesets || (rawOrd && rawOrd.namesets) || (rawOrd.firstNameset ? [rawOrd.firstNameset] : []);

    var item = items[0] || {};
    var fotoDepan = item.fotoDepan || '';
    var fotoBelakang = item.fotoBelakang || '';
    var fotoKerah = item.fotoKerah || '';
    var fotoBawah = item.fotoBawah || '';

    var perms = getStagePermissions();
    var lockAttr = ' disabled style="cursor:not-allowed;opacity:0.65;" title="Terkunci: Hanya petugas bagian terkait yang dapat menekan tombol ini"';

    var content = 
      '<div class="modal-card" style="max-width:1050px;width:95vw;">' +
        '<div class="modal-header">' +
          '<div>' +
            '<h3 style="margin:0;font-size:18px;">Rincian Pesanan: ' + noOrder + '</h3>' +
            '<small style="color:var(--text-muted);">' + tipeOrder + ' | ' + namaPelanggan + ' (' + nomorWa + ')</small>' +
          '</div>' +
          '<button class="btn-icon btn-secondary" onclick="closeModal(); if (window.productionActiveTab || window.rawFloorOrders) refreshFloorKanban();">✕</button>' +
        '</div>' +
        '<div class="modal-body">' +

          // Ringkasan Info Order (Tagihan hanya tampil untuk Owner & Admin)
          '<div style="display:grid;grid-template-columns:' + (perms.canSeeFinance ? 'repeat(4,1fr)' : 'repeat(2,1fr)') + ';gap:10px;margin-bottom:18px;background:#f8fafc;padding:14px;border-radius:12px;border:1px solid var(--border-color);">' +
            '<div><span style="font-size:11px;color:var(--text-muted);">Jumlah Pesanan</span><br><strong>' + totalPcs + ' PCS</strong></div>' +
            (perms.canSeeFinance ?
              '<div><span style="font-size:11px;color:var(--text-muted);">Total Tagihan</span><br><strong>Rp ' + (totalTagihan ? totalTagihan.toLocaleString('id-ID') : '-') + '</strong></div>' +
              '<div><span style="font-size:11px;color:var(--text-muted);">Sisa Tagihan</span><br><strong style="color:' + (sisaTagihan > 0 ? '#dc2626' : '#16a34a') + '">Rp ' + (sisaTagihan ? sisaTagihan.toLocaleString('id-ID') : '0') + '</strong></div>' : ''
            ) +
            '<div><span style="font-size:11px;color:var(--text-muted);">Status Order</span><br><span class="status-pill sublim">' + statusOrder + '</span></div>' +
          '</div>' +

          // RINCIAN DAFTAR BAJU PER PCS DENGAN CHECKLIST PROGRES LENGKAP
          (function() {
            var unitRows = [];
            (items || []).forEach(function(itm, itmIdx) {
              var qty = Math.max(1, parseInt(itm.totalPcs, 10) || 1);
              var itmNs = namesets.filter(function(n) { return n.itemId === itm.itemId; });
              var unitStates = Array.isArray(itm.unitStates) ? itm.unitStates : [];
              for (var u = 0; u < qty; u++) {
                var uState = unitStates[u] || {};
                var uProg = uState.stageProgress || itm.stageProgress || { sublim: false, qc: false, packing: false };
                var uDesain = (uState.desainSent !== undefined) ? !!uState.desainSent : !!itm.desainSent;
                var uId = uState.unitId || ((itm.itemId || ('idx_' + itmIdx)) + (qty > 1 ? ('__u' + u) : ''));
                unitRows.push({
                  itm: itm,
                  itmIdx: itmIdx,
                  unitIdx: u,
                  isMultiUnit: qty > 1,
                  ns: itmNs[u] || (qty === 1 ? itmNs[0] : null),
                  prog: uProg,
                  desainSent: uDesain,
                  desainId: uId,
                  rowKey: (itm.itemId || ('itm_' + itmIdx)) + '_u' + u
                });
              }
            });
            if (unitRows.length === 0) return '';

            return '<div style="margin-bottom:20px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:6px;">' +
                '<h4 style="font-size:14px;font-weight:800;color:var(--primary);margin:0;">Rincian ' + unitRows.length + ' Baju dalam Resi Ini — Checklist Progres Per PCS</h4>' +
                '<span style="font-size:11px;color:var(--text-muted);">Klik tombol di tiap baju untuk menandai selesai/batal (Real-time Sync)</span>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:1fr;gap:10px;max-height:480px;overflow-y:auto;padding-right:6px;">' +
                unitRows.map(function(row, rowIdx) {
                  var itm = row.itm;
                  var hasValidNs = row.ns && (tipeOrder !== 'Online' || isRealOnlineNameset(row.ns, itm && itm.namaModel));
                  var nsStr = hasValidNs ? (row.ns.namaPemain + ' • ' + (row.ns.nomorPunggung || '-')) : '';
                  var sizeStr = (row.ns && row.ns.ukuran) ? row.ns.ukuran : ((itm.sizeBreakdown && itm.sizeBreakdown.ukuran) ? itm.sizeBreakdown.ukuran : (itm.ukuran || 'Size L (Dewasa)'));
                  var prog = row.prog || { sublim: false, qc: false, packing: false };
                  var rowKey = row.rowKey;
                  var showDesainItem = (tipeOrder !== 'Offline') && perms.canSublim;
                  var itemDesainActive = !!row.desainSent;

                  return '<div class="item-prod-row" id="itemRow_' + rowKey + '" style="background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:14px;box-shadow:0 1px 3px rgba(0,0,0,0.05);">' +
                    // Kolom 1: Foto Thumbnail Besar & Zoom
                    '<div style="display:flex;align-items:center;gap:12px;flex:1;min-width:0;">' +
                      (itm.fotoDepan ?
                        '<div style="position:relative;width:68px;height:68px;border-radius:8px;overflow:hidden;background:#f1f5f9;border:1px solid #cbd5e1;cursor:pointer;flex-shrink:0;" onclick="openLightbox(\'' + itm.fotoDepan + '\', \'' + (itm.namaModel || 'Desain') + '\')">' +
                          buildArteesImgTag(itm.fotoDepan, itm.namaModel || 'Desain', 'w300', 'style="width:100%;height:100%;object-fit:contain;background:#f8fafc;"') +
                          '<span style="position:absolute;bottom:2px;right:2px;background:rgba(0,0,0,0.65);color:#fff;font-size:9px;padding:1px 4px;border-radius:3px;">🔍</span>' +
                        '</div>' :
                        '<div style="width:68px;height:68px;border-radius:8px;background:#f1f5f9;border:1px dashed #cbd5e1;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-size:10px;text-align:center;flex-shrink:0;">No<br>Foto</div>'
                      ) +
                      // Kolom 2: Info Lengkap Baju
                      '<div style="flex:1;min-width:0;">' +
                        '<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;flex-wrap:wrap;">' +
                          '<span style="background:#ede9fe;color:#7c3aed;font-size:10px;font-weight:800;padding:2px 8px;border-radius:4px;">Baju #' + (rowIdx + 1) + '</span> ' +
                          '<span style="background:#0f172a;color:#fff;font-size:11px;font-weight:800;padding:2px 8px;border-radius:4px;">' + sizeStr + '</span>' +
                          (nsStr ? '<span style="background:#fef9c3;color:#854d0e;font-size:11px;font-weight:800;padding:2px 8px;border-radius:4px;border:1px solid #fef08a;">NAMESET: ' + nsStr + '</span>' : '') +
                        '</div>' +
                        '<div style="font-size:13px;font-weight:700;color:var(--text-main);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + (itm.namaModel || 'Jersey Printing Sublim') + '</div>' +
                        '<div style="font-size:11px;color:var(--text-muted);">' + (itm.materialKain || itm.material || 'Dryfit Milano') + ' • Lengan: ' + (itm.modelLengan || 'Pendek') + '</div>' +
                        (itm.catatanItem && itm.catatanItem !== '-' ? '<div style="font-size:11px;color:#1e40af;background:#eff6ff;border:1px solid #bfdbfe;padding:3px 7px;border-radius:4px;margin-top:4px;"><strong>Catatan:</strong> ' + itm.catatanItem + '</div>' : '') +
                      '</div>' +
                    '</div>' +
                    // Kolom 3: Checklist Progres Per PCS (DESAIN untuk Online Owner/Admin/Sublim + SUBLIM + QC + KIRIM)
                    '<div style="display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0;">' +
                      '<span style="font-size:10px;font-weight:700;color:var(--text-muted);letter-spacing:0.3px;">PROGRES BAJU #' + (rowIdx + 1) + ':</span>' +
                      '<div class="status-btn-group" style="display:flex;gap:4px;width:' + (showDesainItem ? '295px' : '240px') + ';">' +
                        (showDesainItem ?
                          '<button type="button" class="status-toggle-btn ' + (itemDesainActive ? 'active-desain' : '') + '" id="btnDesain_' + rowKey + '" ' +
                            'onclick="toggleItemDesainSent(this, \'' + ordId + '\', \'' + row.desainId + '\')">' +
                            (itemDesainActive ? 'DESAIN OK' : 'DESAIN') +
                          '</button>'
                          : '') +
                        '<button type="button" class="status-toggle-btn ' + (prog.sublim ? 'active-sublim' : '') + '" id="btnSublim_' + rowKey + '" ' +
                          (perms.canSublim ? 'onclick="toggleItemProgressStage(\'' + ordId + '\', \'' + noOrder + '\', \'' + (itm.itemId || '') + '\', \'sublim\', ' + row.itmIdx + ', \'' + rowKey + '\', ' + row.unitIdx + ')"' : lockAttr) + '>' +
                          (prog.sublim ? 'SUBLIM OK' : 'SUBLIM') +
                        '</button>' +
                        '<button type="button" class="status-toggle-btn ' + (prog.qc ? 'active-qc' : '') + '" id="btnQc_' + rowKey + '" ' +
                          (perms.canQc ? 'onclick="toggleItemProgressStage(\'' + ordId + '\', \'' + noOrder + '\', \'' + (itm.itemId || '') + '\', \'qc\', ' + row.itmIdx + ', \'' + rowKey + '\', ' + row.unitIdx + ')"' : lockAttr) + '>' +
                          (prog.qc ? 'QC OK' : 'QC') +
                        '</button>' +
                        '<button type="button" class="status-toggle-btn ' + (prog.packing ? 'active-kirim' : '') + '" id="btnPacking_' + rowKey + '" ' +
                          (perms.canPacking ? 'onclick="toggleItemProgressStage(\'' + ordId + '\', \'' + noOrder + '\', \'' + (itm.itemId || '') + '\', \'packing\', ' + row.itmIdx + ', \'' + rowKey + '\', ' + row.unitIdx + ')"' : lockAttr) + '>' +
                          (prog.packing ? 'TERKIRIM' : 'KIRIM') +
                        '</button>' +
                      '</div>' +
                    '</div>' +
                  '</div>';
                }).join('') +
              '</div>' +
            '</div>';
          })() +

          // 4-SLOT FOTO REFERENSI PRODUK GOOGLE DRIVE UNTUK SATUAN (Upload & Ganti Foto khusus Owner & Admin)
          (items && items.length === 1 ? 
            '<div style="margin-bottom:20px;">' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
                '<h4 style="font-size:13px;font-weight:700;color:var(--primary);margin:0;display:flex;align-items:center;gap:6px;">' +
                  '<svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24"><path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z"/></svg> Referensi Gambar Produk (Google Drive Auto-Sync)' +
                '</h4>' +
                '<small style="color:var(--text-muted);">Klik gambar untuk perbesar</small>' +
              '</div>' +
              '<div class="photo-upload-grid">' +
                renderPhotoSlot(ordId, 'fotoDepan', '1. Jersey Depan', fotoDepan, perms.canSeeFinance) +
                renderPhotoSlot(ordId, 'fotoBelakang', '2. Jersey Belakang', fotoBelakang, perms.canSeeFinance) +
                renderPhotoSlot(ordId, 'fotoKerah', '3. Model Kerah', fotoKerah, perms.canSeeFinance) +
                renderPhotoSlot(ordId, 'fotoBawah', '4. Model Celana/Bawah', fotoBawah, perms.canSeeFinance) +
              '</div>' +
            '</div>' : ''
          ) +

          // TABEL NAMESET (Hanya tampil untuk Order Offline/Tim, disembunyikan di Order Online)
          (tipeOrder !== 'Online' && namesets.length > 0 ? 
            '<div style="margin-bottom:16px;">' +
              '<h4 style="font-size:13px;font-weight:700;margin-bottom:8px;">Daftar Pemain & Nameset (' + namesets.length + ' Baris)</h4>' +
              '<div class="table-responsive" style="max-height:160px;overflow-y:auto;border:1px solid var(--border-color);border-radius:8px;">' +
                renderNamesetTable(namesets) +
              '</div>' +
            '</div>' : ''
          ) +

          '<div class="modal-footer" style="padding:16px 0 0 0;background:transparent;display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
            '<div style="display:flex;gap:8px;">' +
              ((appState.user && (appState.user.role === 'OWNER' || appState.user.role === 'ADMIN')) ?
                '<button type="button" class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openEditOrderModal(\'' + ordId + '\')">✏️ Edit Order</button>' +
                '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteOrder(\'' + ordId + '\', \'' + noOrder + '\', true)">🗑️ Hapus Order</button>' : ''
              ) +
            '</div>' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal(); if (window.productionActiveTab || window.rawFloorOrders) refreshFloorKanban();">Tutup & Simpan</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    openModal(content);
}

function renderPhotoSlot(orderId, slotKey, title, imgUrl, canEditPhotos) {
  var hasImg = (imgUrl && imgUrl.trim() !== '' && imgUrl !== '-');
  var thumbHtml = hasImg 
    ? buildArteesImgTag(imgUrl, title, 'w480', 'onclick="openLightbox(\'' + imgUrl + '\', \'' + title + '\')"')
    : '<div class="photo-empty-placeholder">' +
        '<svg width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>' +
        '<span>Belum ada foto</span>' +
      '</div>';

  return '' +
    '<div class="photo-slot-card" id="slotCard_' + slotKey + '">' +
      '<div class="photo-slot-title">' + title + '</div>' +
      '<div class="photo-thumb-container" id="thumbContainer_' + slotKey + '">' +
        thumbHtml +
      '</div>' +
      (canEditPhotos ?
        '<div class="photo-slot-actions">' +
          '<input type="file" id="fileInput_' + slotKey + '" accept="image/*" style="display:none;" onchange="handlePhotoFileSelected(event, \'' + orderId + '\', \'' + slotKey + '\', \'' + title + '\')">' +
          '<button type="button" class="btn btn-secondary btn-sm" style="width:100%;font-size:11px;" onclick="document.getElementById(\'fileInput_' + slotKey + '\').click()">' +
            (hasImg ? 'Ganti Foto' : '+ Upload GDrive') +
          '</button>' +
        '</div>'
        : ''
      ) +
    '</div>';
}

function handlePhotoFileSelected(e, orderId, slotKey, title) {
  if (!getStagePermissions().canSeeFinance) {
    showToast('Akses ditolak: Hanya Owner dan Admin yang dapat mengubah atau mengunggah foto.', 'error');
    if (e && e.target) e.target.value = '';
    return;
  }
  var file = e.target.files[0];
  if (!file) return;

  if (file.size > 5242880) {
    showToast('Ukuran foto terlalu besar. Maksimal 5 MB!', 'error');
    e.target.value = '';
    return;
  }

  var reader = new FileReader();
  reader.onload = function(ev) {
    compressOrderPhotoDataUrl_(ev.target.result, function(compressed) {
      callBackend('apiUploadOrderPhoto', {
        orderId: orderId,
        slotKey: slotKey,
        base64Data: compressed,
        fileName: (slotKey || 'photo') + '_' + Date.now() + '.jpg'
      }).then(function(res) {
        showToast((title || 'Foto') + ' berhasil diupload!', 'success');
        openOrderDetailModal(orderId);
      });
    });
  };
  reader.readAsDataURL(file);
}

function openLightbox(imgUrl, title) {
  closeLightbox();
  var resolvedUrl = resolveArteesImgUrl(imgUrl, 'w1200');
  var safeRaw = String(imgUrl || '').replace(/"/g, '&quot;');
  var safeAlt = String(title || 'Foto').replace(/"/g, '&quot;');
  var lb = document.createElement('div');
  lb.className = 'lightbox-backdrop';
  lb.id = 'activeLightbox';
  lb.onclick = function(e) {
    if (e.target === lb) closeLightbox();
  };
  lb.innerHTML =
    '<div class="lightbox-content">' +
      '<button class="lightbox-close" onclick="closeLightbox()">✕</button>' +
      '<img src="' + resolvedUrl.replace(/"/g, '&quot;') + '" data-raw-src="' + safeRaw + '" data-img-sz="w1200" alt="' + safeAlt + '" onerror="handleArteesImgError(this)">' +
      '<div class="lightbox-title">' + (title || 'Preview Gambar Google Drive') + '</div>' +
    '</div>';
  document.body.appendChild(lb);
}

function closeLightbox() {
  var existing = document.getElementById('activeLightbox');
  if (existing) existing.remove();
}

// Google Drive Status & Backup
function openDriveStatusModal() {
  openModal(
    '<div class="modal-card" style="max-width:500px;">' +
      '<div class="modal-header">' +
        '<h3>Status Penyimpanan Google Drive</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body" style="text-align:center;padding:24px;">' +
        '<div class="spinner" style="margin:0 auto 10px;"></div>' +
        '<p>Memeriksa status folder Google Drive...</p>' +
      '</div>' +
    '</div>'
  );

  callBackend('apiGetDriveStatus').then(function(res) {
    var content = 
      '<div class="modal-card" style="max-width:500px;">' +
        '<div class="modal-header">' +
          '<h3>Status Penyimpanan Google Drive</h3>' +
          '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
        '</div>' +
        '<div class="modal-body">' +
          '<div style="text-align:center;margin-bottom:20px;">' +
            '<div style="width:54px;height:54px;border-radius:14px;background:#dcfce7;color:#16a34a;display:flex;align-items:center;justify-content:center;margin:0 auto 10px;font-size:24px;">' +
              '📁' +
            '</div>' +
            '<h4 style="font-size:16px;font-weight:700;color:var(--text-main);">Google Drive Terkoneksi</h4>' +
            '<p style="font-size:12px;color:var(--text-muted);">Folder induk: <strong>' + res.rootFolderName + '</strong></p>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px;">' +
            '<div style="background:#f8fafc;padding:12px;border-radius:10px;text-align:center;border:1px solid var(--border-color);">' +
              '<div style="font-size:20px;font-weight:800;color:var(--primary);">' + res.totalFoto + '</div>' +
              '<div style="font-size:11px;color:var(--text-muted);">Foto Order Tersimpan</div>' +
            '</div>' +
            '<div style="background:#f8fafc;padding:12px;border-radius:10px;text-align:center;border:1px solid var(--border-color);">' +
              '<div style="font-size:20px;font-weight:800;color:#16a34a;">' + res.totalBackup + '</div>' +
              '<div style="font-size:11px;color:var(--text-muted);">Snapshot Backup</div>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:10px;">' +
            '<a href="' + res.rootFolderUrl + '" target="_blank" class="btn btn-secondary" style="flex:1;text-align:center;text-decoration:none;">Buka di GDrive ↗</a>' +
            '<button class="btn btn-primary" style="flex:1;" onclick="triggerBackupDatabase(this)">Backup Sekarang</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    openModal(content);
  });
}

function triggerBackupDatabase(btn) {
  if (confirm('Buat salinan arsip cadangan (snapshot) Google Sheets ke Google Drive sekarang?')) {
    callBackend('apiBackupDatabase', null, btn).then(function(res) {
      showToast(res.message, 'success');
      alert('Snapshot Database Berhasil!\n\nNama Berkas: ' + res.backupName + '\nTersimpan di Google Drive folder Database_Backup.');
    });
  }
}

// Sublim Toggle Action
function toggleSublimModal(orderId, currentStatus) {
  var nextStatus = 'Proses';
  if (currentStatus === 'Belum Mulai') nextStatus = 'Proses';
  else if (currentStatus === 'Proses') nextStatus = 'Selesai';
  else if (currentStatus === 'Selesai') nextStatus = 'Belum Mulai'; // Pembatalan jika salah klik

  if (confirm('Ubah status Printing Sublim order ini menjadi "' + nextStatus + '"?')) {
    callBackend('apiToggleSublim', { orderId: orderId, newStatus: nextStatus }).then(function(res) {
      showToast(res.message, 'success');
      refreshFloorKanban();
    });
  }
}

// Zero-Popup Instant Optimistic Floor Status Toggles
function isOrderLockedBySJ_(ord) {
  if (!ord || !ord.konveksi) return false;
  var k = ord.konveksi;
  return (parseInt(k.totalKirim, 10) || 0) > 0 || (Array.isArray(k.batches) && k.batches.length > 0);
}

function handleFloorToggleDesain(btn, orderId, nomorOrder) {
  if (!getStagePermissions().canSublim) {
    showToast('Akses ditolak: Hanya Owner, Admin, atau Operator Printing/Sublim yang dapat menandai desain.', 'error');
    return;
  }
  var ord = (window.rawFloorOrders || []).find(function(x) {
    return (orderId && x.orderId === orderId) || (nomorOrder && x.nomorOrder === nomorOrder);
  });
  if (isOrderLockedBySJ_(ord)) {
    showToast('Terkunci: Order ini sudah masuk Surat Jalan Konveksi sehingga tidak bisa diubah lagi.', 'warning');
    return;
  }
  var isCurrentlyActive = btn.classList.contains('active-desain');
  var newActive = !isCurrentlyActive;

  // 1. Instant Visual Toggle (0 ms)
  if (newActive) {
    btn.classList.add('active-desain');
    btn.innerText = 'DESAIN OK';
  } else {
    btn.classList.remove('active-desain');
    btn.innerText = 'DESAIN';
  }

  // 2. Update In-Memory Data (0 ms) - Tidak memengaruhi KPI/Rekapan
  if (ord) {
    ord.desainSent = newActive;
  }

  // 3. Background Non-Blocking Persistence
  callBackend('apiToggleDesainSent', { orderId: orderId, desainSent: newActive }).then(function(res) {
    showToast(res.message, 'success');
  }).catch(function(err) {
    // Revert if error
    if (isCurrentlyActive) {
      btn.classList.add('active-desain');
      btn.innerText = 'DESAIN OK';
    } else {
      btn.classList.remove('active-desain');
      btn.innerText = 'DESAIN';
    }
    if (ord) {
      ord.desainSent = isCurrentlyActive;
    }
    showToast('Gagal update tanda desain: ' + (err.message || err), 'error');
  });
}

window._itemToggleQueues = window._itemToggleQueues || {};
window._itemToggleInFlightCount = window._itemToggleInFlightCount || 0;
window._lastLocalStageMutationAt = window._lastLocalStageMutationAt || 0;

function enqueueOrderItemToggle(orderKey, taskFn) {
  var prev = window._itemToggleQueues[orderKey] || Promise.resolve();
  var next = prev.then(taskFn, taskFn);
  window._itemToggleQueues[orderKey] = next.catch(function() {});
  return next;
}

function toggleItemProgressStage(orderId, noOrder, itemId, stage, itemIdx, rowKey, unitIdx) {
  var perms = getStagePermissions();
  var stageCfg = {
    sublim: { allowed: perms.canSublim, btnPrefix: 'btnSublim_', activeClass: 'active-sublim', labelOn: 'SUBLIM OK', labelOff: 'SUBLIM', errRole: 'Operator Printing/Sublim' },
    qc: { allowed: perms.canQc, btnPrefix: 'btnQc_', activeClass: 'active-qc', labelOn: 'QC OK', labelOff: 'QC', errRole: 'Petugas QC' },
    packing: { allowed: perms.canPacking, btnPrefix: 'btnPacking_', activeClass: 'active-kirim', labelOn: 'TERKIRIM', labelOff: 'KIRIM', errRole: 'Bagian Packing & Kirim' }
  }[stage];
  if (!stageCfg) return;
  if (!stageCfg.allowed) {
    showToast('Akses ditolak: Hanya Owner, Admin, atau ' + stageCfg.errRole + ' yang dapat mengubah tahap ini.', 'error');
    return;
  }

  var btn = document.getElementById(stageCfg.btnPrefix + rowKey);
  if (btn && btn.disabled) return;
  var wasActive = btn ? btn.classList.contains(stageCfg.activeClass) : false;
  var nextActive = !wasActive;

  if (btn) {
    btn.disabled = true;
    btn.classList.toggle(stageCfg.activeClass, nextActive);
    btn.innerText = nextActive ? stageCfg.labelOn : stageCfg.labelOff;
  }

  window._lastLocalStageMutationAt = Date.now();
  window._itemToggleInFlightCount = (window._itemToggleInFlightCount || 0) + 1;

  enqueueOrderItemToggle(orderId || noOrder, function() {
    return callBackend('apiToggleItemProgress', {
      orderId: orderId,
      nomorOrder: noOrder,
      itemId: itemId,
      stage: stage,
      itemIndex: itemIdx,
      unitIndex: unitIdx,
      active: nextActive
    });
  }).then(function(res) {
    window._lastLocalStageMutationAt = Date.now();
    if (btn) btn.disabled = false;
    window._itemToggleInFlightCount = Math.max(0, (window._itemToggleInFlightCount || 1) - 1);

    if (btn && res && res.progress && typeof res.progress[stage] === 'boolean') {
      var serverState = !!res.progress[stage];
      btn.classList.toggle(stageCfg.activeClass, serverState);
      btn.innerText = serverState ? stageCfg.labelOn : stageCfg.labelOff;
    }

    if (window.rawFloorOrders && Array.isArray(window.rawFloorOrders)) {
      var ordObj = window.rawFloorOrders.find(function(x) { return x.orderId === orderId || x.nomorOrder === noOrder; });
      if (ordObj) {
        var targetItem = (ordObj.allItems || [])[itemIdx];
        if (targetItem) {
          if (Array.isArray(targetItem.unitStates) && targetItem.unitStates[unitIdx || 0]) {
            targetItem.unitStates[unitIdx || 0].stageProgress = res.progress || Object.assign({}, targetItem.unitStates[unitIdx || 0].stageProgress, (function() { var o = {}; o[stage] = nextActive; return o; })());
          }
          if (!targetItem.stageProgress) targetItem.stageProgress = { sublim: false, qc: false, packing: false };
          if ((targetItem.totalPcs || 1) <= 1) targetItem.stageProgress[stage] = nextActive;
        }
        if (res && res.summary) {
          ordObj.itemProgressSummary = {
            hasProgress: true,
            sublimCount: res.summary.sublimPcs,
            qcCount: res.summary.qcPcs,
            packingCount: res.summary.packingPcs
          };
          var totOrderPcs = res.summary.totalPcs || ordObj.totalPcs || 1;
          if (!ordObj.sublim) ordObj.sublim = {};
          ordObj.sublim.status = (res.summary.sublimPcs >= totOrderPcs && totOrderPcs > 0)
            ? 'Selesai'
            : (res.summary.sublimPcs > 0 ? 'Proses' : 'Belum Mulai');
          if (!ordObj.qc) ordObj.qc = {};
          ordObj.qc.siapJahit = res.summary.qcPcs || 0;
          if (stage === 'packing') {
            if (res.summary.packingPcs >= totOrderPcs && totOrderPcs > 0) ordObj.statusOrder = 'Dikirim';
            else if (ordObj.statusOrder === 'Dikirim') ordObj.statusOrder = 'Diproses';
          }
        }
      }
      if (typeof recalculateFloorKPIDynamically === 'function' && document.getElementById('kpiFloorBox')) {
        recalculateFloorKPIDynamically();
      }
      if (typeof applyFloorFilters === 'function' && document.getElementById('floorCardsContainer')) {
        applyFloorFilters();
      }
    }
    showToast((res && res.message) ? res.message : 'Status baju diperbarui.', 'success');
  }).catch(function(err) {
    if (btn) {
      btn.disabled = false;
      btn.classList.toggle(stageCfg.activeClass, wasActive);
      btn.innerText = wasActive ? stageCfg.labelOn : stageCfg.labelOff;
    }
    window._itemToggleInFlightCount = Math.max(0, (window._itemToggleInFlightCount || 1) - 1);
    showToast('Gagal memperbarui status baju: ' + (err && err.message ? err.message : err), 'error');
  });
}

function toggleItemDesainSent(btn, orderId, itemId) {
  if (!getStagePermissions().canSublim) {
    showToast('Akses ditolak: Hanya Owner, Admin, atau Operator Printing/Sublim yang dapat menandai desain.', 'error');
    return;
  }
  if (btn.disabled) return;
  var isCurrentlyActive = btn.classList.contains('active-desain');
  var newActive = !isCurrentlyActive;

  btn.disabled = true;
  if (newActive) {
    btn.classList.add('active-desain');
    btn.innerText = 'DESAIN OK';
  } else {
    btn.classList.remove('active-desain');
    btn.innerText = 'DESAIN';
  }

  window._lastLocalStageMutationAt = Date.now();
  window._itemToggleInFlightCount = (window._itemToggleInFlightCount || 0) + 1;

  enqueueOrderItemToggle(orderId, function() {
    return callBackend('apiToggleDesainSent', { orderId: orderId, itemId: itemId, desainSent: newActive });
  }).then(function(res) {
    window._lastLocalStageMutationAt = Date.now();
    btn.disabled = false;
    window._itemToggleInFlightCount = Math.max(0, (window._itemToggleInFlightCount || 1) - 1);
    if (window.rawFloorOrders && Array.isArray(window.rawFloorOrders)) {
      var ordObj = window.rawFloorOrders.find(function(x) { return x.orderId === orderId; });
      if (ordObj && Array.isArray(ordObj.allItems)) {
        ordObj.allItems.forEach(function(it) {
          if (Array.isArray(it.unitStates)) {
            it.unitStates.forEach(function(us) {
              if (us.unitId === itemId || it.itemId === itemId) us.desainSent = newActive;
            });
          }
        });
      }
    }
    showToast(res.message, 'success');
  }).catch(function(err) {
    btn.disabled = false;
    window._itemToggleInFlightCount = Math.max(0, (window._itemToggleInFlightCount || 1) - 1);
    if (isCurrentlyActive) {
      btn.classList.add('active-desain');
      btn.innerText = 'DESAIN OK';
    } else {
      btn.classList.remove('active-desain');
      btn.innerText = 'DESAIN';
    }
    showToast('Gagal update tanda desain: ' + (err.message || err), 'error');
  });
}

function handleToggleMakloonPart(btn, orderId, stage, partName) {
  var perms = getStagePermissions();
  if (stage === 'print' && !perms.canSublim) {
    showToast('Akses ditolak: Khusus Operator Sublim / Admin / Owner.', 'error');
    return;
  }
  if (stage === 'qc' && !perms.canQc) {
    showToast('Akses ditolak: Khusus Petugas QC / Admin / Owner.', 'error');
    return;
  }
  var isCurrentlyOn = btn.innerText.indexOf('✓') === 0;
  var newDone = !isCurrentlyOn;
  var shortLbl = (partName === 'Badan Depan') ? 'Depan' : partName;
  var activeBg = (stage === 'print') ? '#ea580c' : '#dc2626';
  var activeBorder = (stage === 'print') ? '#c2410c' : '#b91c1c';

  btn.innerText = (newDone ? '✓ ' : '') + shortLbl;
  btn.style.background = newDone ? activeBg : '#f8fafc';
  btn.style.borderColor = newDone ? activeBorder : '#cbd5e1';
  btn.style.color = newDone ? '#ffffff' : '#475569';

  var ord = (window.rawFloorOrders || []).find(function(x) { return x.orderId === orderId; });
  if (ord) {
    if (!ord.makloonParts) ord.makloonParts = { print: {}, qc: {} };
    if (!ord.makloonParts[stage]) ord.makloonParts[stage] = {};
    if (newDone) ord.makloonParts[stage][partName] = true;
    else delete ord.makloonParts[stage][partName];
  }

  callBackend('apiToggleMakloonPartFlag', { orderId: orderId, stage: stage, part: partName, done: newDone }).then(function(res) {
    showToast(res.message, 'success');
  }).catch(function(err) {
    btn.innerText = (isCurrentlyOn ? '✓ ' : '') + shortLbl;
    btn.style.background = isCurrentlyOn ? activeBg : '#f8fafc';
    btn.style.borderColor = isCurrentlyOn ? activeBorder : '#cbd5e1';
    btn.style.color = isCurrentlyOn ? '#ffffff' : '#475569';
    if (ord && ord.makloonParts && ord.makloonParts[stage]) {
      if (isCurrentlyOn) ord.makloonParts[stage][partName] = true;
      else delete ord.makloonParts[stage][partName];
    }
    showToast('Gagal update penanda: ' + (err.message || err), 'error');
  });
}

function handleFloorToggleCutting(btn, orderId, nomorOrder) {
  var perms = getStagePermissions();
  if (!perms.canCutting && !perms.canSublim && !perms.canQc) {
    showToast('Akses ditolak: Khusus Operator Produksi / Admin / Owner.', 'error');
    return;
  }
  var isCurrentlyActive = btn.classList.contains('active-cutting');
  var newActive = !isCurrentlyActive;

  if (newActive) {
    btn.classList.add('active-cutting');
    btn.innerText = 'CUTTING OK';
  } else {
    btn.classList.remove('active-cutting');
    btn.innerText = 'CUTTING';
  }

  var ord = (window.rawFloorOrders || []).find(function(x) {
    return (orderId && x.orderId === orderId) || (nomorOrder && x.nomorOrder === nomorOrder);
  });
  if (ord) {
    ord.cuttingDone = newActive;
  }

  callBackend('apiToggleCuttingFlag', { orderId: orderId, cuttingDone: newActive }).then(function(res) {
    showToast(res.message, 'success');
  }).catch(function(err) {
    if (isCurrentlyActive) {
      btn.classList.add('active-cutting');
      btn.innerText = 'CUTTING OK';
    } else {
      btn.classList.remove('active-cutting');
      btn.innerText = 'CUTTING';
    }
    if (ord) ord.cuttingDone = isCurrentlyActive;
    showToast('Gagal update Cutting: ' + (err.message || err), 'error');
  });
}

function handleFloorToggleSublim(btn, orderId, nomorOrder) {
  if (!getStagePermissions().canSublim) {
    showToast('Akses ditolak: Khusus Operator Sublim / Admin / Owner.', 'error');
    return;
  }
  var ordCheckSub = (window.rawFloorOrders || []).find(function(x) {
    return (orderId && x.orderId === orderId) || (nomorOrder && x.nomorOrder === nomorOrder);
  });
  if (isOrderLockedBySJ_(ordCheckSub)) {
    showToast('Terkunci: Order ini sudah masuk Surat Jalan Konveksi sehingga tidak bisa diubah lagi.', 'warning');
    return;
  }
  var isCurrentlyActive = btn.classList.contains('active-sublim');
  var newActive = !isCurrentlyActive;

  // 1. Instant Visual Toggle (0 ms)
  if (newActive) {
    btn.classList.add('active-sublim');
    btn.innerText = 'SUBLIM OK';
  } else {
    btn.classList.remove('active-sublim');
    btn.innerText = 'SUBLIM';
  }

  // 2. Update In-Memory Data & Sync Matrix Real-Time (0 ms)
  var ord = (window.rawFloorOrders || []).find(function(x) {
    return (orderId && x.orderId === orderId) || (nomorOrder && x.nomorOrder === nomorOrder);
  });
  if (ord) {
    if (!ord.sublim) ord.sublim = {};
    ord.sublim.status = newActive ? 'Selesai' : 'Belum Mulai';
    recalculateFloorKPIDynamically();
    applyFloorFilters();
  }

  // 3. Background Non-Blocking Persistence
  var newStatus = newActive ? 'Selesai' : 'Belum Mulai';
  callBackend('apiToggleSublim', { orderId: orderId, nomorOrder: nomorOrder, newStatus: newStatus }).then(function(res) {
    showToast(res.message, 'success');
  }).catch(function(err) {
    // Revert if error
    if (isCurrentlyActive) {
      btn.classList.add('active-sublim');
      btn.innerText = 'SUBLIM OK';
    } else {
      btn.classList.remove('active-sublim');
      btn.innerText = 'SUBLIM';
    }
    if (ord) {
      ord.sublim.status = isCurrentlyActive ? 'Selesai' : 'Belum Mulai';
      recalculateFloorKPIDynamically();
      applyFloorFilters();
    }
    showToast('Gagal update Sublim: ' + (err.message || err), 'error');
  });
}

function handleFloorToggleQC(btn, orderId, totalPcs, nomorOrder) {
  if (!getStagePermissions().canQc) {
    showToast('Akses ditolak: Khusus Petugas QC / Admin / Owner.', 'error');
    return;
  }
  var ordCheckQc = (window.rawFloorOrders || []).find(function(x) {
    return (orderId && x.orderId === orderId) || (nomorOrder && x.nomorOrder === nomorOrder);
  });
  if (isOrderLockedBySJ_(ordCheckQc)) {
    showToast('Terkunci: Order ini sudah masuk Surat Jalan Konveksi sehingga tidak bisa diubah lagi.', 'warning');
    return;
  }
  var isCurrentlyActive = btn.classList.contains('active-qc');
  var newActive = !isCurrentlyActive;

  if (newActive) {
    btn.classList.add('active-qc');
    btn.innerText = 'QC OK';
  } else {
    btn.classList.remove('active-qc');
    btn.innerText = 'QC';
  }

  var ord = (window.rawFloorOrders || []).find(function(x) {
    return (orderId && x.orderId === orderId) || (nomorOrder && x.nomorOrder === nomorOrder);
  });
  if (ord) {
    if (!ord.qc) ord.qc = {};
    ord.qc.status = newActive ? 'Lolos QC' : 'Belum QC';
    ord.qc.siapJahit = newActive ? (parseInt(totalPcs, 10) || ord.totalPcs || 0) : 0;
    recalculateFloorKPIDynamically();
    applyFloorFilters();
  }

  var apiFn = newActive ? 'apiSaveQC' : 'apiCancelQC';
  var payload = newActive
    ? { orderId: orderId, nomorOrder: nomorOrder, jumlahDiperiksa: parseInt(totalPcs, 10) || 1, jumlahReject: 0, catatan: 'Quick Toggle QC Floor' }
    : { orderId: orderId, nomorOrder: nomorOrder };

  callBackend(apiFn, payload).then(function(res) {
    showToast(res.message || 'Status QC diperbarui.', 'success');
  }).catch(function(err) {
    if (isCurrentlyActive) {
      btn.classList.add('active-qc');
      btn.innerText = 'QC OK';
    } else {
      btn.classList.remove('active-qc');
      btn.innerText = 'QC';
    }
    if (ord) {
      ord.qc.status = isCurrentlyActive ? 'Lolos QC' : 'Belum QC';
      recalculateFloorKPIDynamically();
      applyFloorFilters();
    }
    showToast('Gagal update QC: ' + (err.message || err), 'error');
  });
}

function handleFloorToggleKirim(btn, orderId, totalPcs, nomorOrder) {
  if (!getStagePermissions().canPacking) {
    showToast('Akses ditolak: Hanya Owner, Admin, atau Bagian Packing & Kirim yang dapat mengubah status KIRIM.', 'error');
    return;
  }
  if (btn && btn.disabled) return;

  var isCurrentlyActive = btn ? btn.classList.contains('active-kirim') : false;
  var newActive = !isCurrentlyActive;

  var ord = (window.rawFloorOrders || []).find(function(x) {
    return (orderId && x.orderId === orderId) || (nomorOrder && x.nomorOrder === nomorOrder);
  });
  var prevStatusOrder = ord ? ord.statusOrder : 'Diproses';
  var prevSummary = (ord && ord.itemProgressSummary) ? JSON.parse(JSON.stringify(ord.itemProgressSummary)) : null;

  if (btn) {
    btn.disabled = true;
    btn.classList.toggle('active-kirim', newActive);
    btn.innerText = newActive ? 'TERKIRIM' : 'KIRIM';
  }

  if (ord) {
    var totOrdPcs = parseInt(totalPcs, 10) || ord.totalPcs || 1;
    ord.statusOrder = newActive ? 'Dikirim' : 'Diproses';
    if (ord.itemDetail) {
      if (!ord.itemDetail.stageProgress) ord.itemDetail.stageProgress = { sublim: false, qc: false, packing: false };
      ord.itemDetail.stageProgress.packing = newActive;
    }
    if (Array.isArray(ord.allItems) && ord.allItems[0]) {
      if (!ord.allItems[0].stageProgress) ord.allItems[0].stageProgress = { sublim: false, qc: false, packing: false };
      ord.allItems[0].stageProgress.packing = newActive;
    }
    ord.itemProgressSummary = Object.assign({}, ord.itemProgressSummary || { hasProgress: true, sublimCount: 0, qcCount: 0, packingCount: 0 }, {
      hasProgress: true,
      packingCount: newActive ? totOrdPcs : 0
    });
    if (typeof recalculateFloorKPIDynamically === 'function') recalculateFloorKPIDynamically();
    if (typeof applyFloorFilters === 'function') applyFloorFilters();
  }

  var targetItemId = (ord && ((ord.itemDetail && ord.itemDetail.itemId) || (ord.allItems && ord.allItems[0] && ord.allItems[0].itemId))) || '';
  window._lastLocalStageMutationAt = Date.now();
  window._itemToggleInFlightCount = (window._itemToggleInFlightCount || 0) + 1;

  enqueueOrderItemToggle(orderId || nomorOrder, function() {
    return callBackend('apiToggleItemProgress', {
      orderId: orderId,
      nomorOrder: nomorOrder,
      itemId: targetItemId,
      itemIndex: 0,
      stage: 'packing',
      unitIndex: 0,
      active: newActive
    });
  }).then(function(res) {
    window._lastLocalStageMutationAt = Date.now();
    window._itemToggleInFlightCount = Math.max(0, (window._itemToggleInFlightCount || 1) - 1);
    if (btn) btn.disabled = false;
    if (ord && res && res.summary) {
      var totP = res.summary.totalPcs || ord.totalPcs || 1;
      ord.itemProgressSummary = {
        hasProgress: true,
        sublimCount: res.summary.sublimPcs,
        qcCount: res.summary.qcPcs,
        packingCount: res.summary.packingPcs
      };
      ord.statusOrder = (res.summary.packingPcs >= totP && totP > 0) ? 'Dikirim' : (ord.statusOrder === 'Dikirim' ? 'Diproses' : ord.statusOrder);
      if (typeof recalculateFloorKPIDynamically === 'function') recalculateFloorKPIDynamically();
      if (typeof applyFloorFilters === 'function') applyFloorFilters();
    }
    showToast((res && res.message) ? res.message : 'Status KIRIM diperbarui.', 'success');
  }).catch(function(err) {
    window._itemToggleInFlightCount = Math.max(0, (window._itemToggleInFlightCount || 1) - 1);
    if (btn) {
      btn.disabled = false;
      btn.classList.toggle('active-kirim', isCurrentlyActive);
      btn.innerText = isCurrentlyActive ? 'TERKIRIM' : 'KIRIM';
    }
    if (ord) {
      ord.statusOrder = prevStatusOrder;
      ord.itemProgressSummary = prevSummary;
      if (ord.itemDetail && ord.itemDetail.stageProgress) ord.itemDetail.stageProgress.packing = isCurrentlyActive;
      if (Array.isArray(ord.allItems) && ord.allItems[0] && ord.allItems[0].stageProgress) ord.allItems[0].stageProgress.packing = isCurrentlyActive;
      if (typeof recalculateFloorKPIDynamically === 'function') recalculateFloorKPIDynamically();
      if (typeof applyFloorFilters === 'function') applyFloorFilters();
    }
    showToast('Gagal memperbarui status KIRIM: ' + (err && err.message ? err.message : err), 'error');
  });
}

function refreshFloorKanban() {
  hideNewOrderRefreshBanner();
  var pendingQueues = [];
  if (window._itemToggleQueues) {
    Object.keys(window._itemToggleQueues).forEach(function(k) {
      if (window._itemToggleQueues[k]) pendingQueues.push(window._itemToggleQueues[k]);
    });
  }
  var waitChain = pendingQueues.length > 0 ? Promise.all(pendingQueues) : Promise.resolve();
  waitChain.then(function() {
    return callBackend('apiGetProductionWorksheet', {});
  }).then(function(res) {
    if (!res) return;
    window.rawFloorOrders = res.orders || [];
    recalculateFloorKPIDynamically();
    applyFloorFilters();
  });
}

function showNewOrderRefreshBanner() {
  var existing = document.getElementById('realtimeNewOrderBanner');
  if (existing) return;
  var div = document.createElement('div');
  div.id = 'realtimeNewOrderBanner';
  div.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:9999;background:linear-gradient(135deg,#0f172a 0%,#1e3a8a 100%);color:#fff;padding:10px 14px;border-radius:12px;box-shadow:0 10px 25px rgba(15,23,42,0.35);display:flex;align-items:center;gap:10px;font-size:12px;border:1px solid #38bdf8;';
  div.innerHTML =
    '<span style="font-weight:700;">🆕 Ada Order Baru / Perubahan Data!</span>' +
    '<button type="button" onclick="refreshFromRealtimeBanner()" style="background:#38bdf8;color:#0f172a;border:none;border-radius:8px;padding:6px 12px;font-weight:800;font-size:11px;cursor:pointer;">🔄 Klik untuk Refresh</button>' +
    '<button type="button" onclick="hideNewOrderRefreshBanner()" title="Tutup" style="background:transparent;color:#94a3b8;border:none;font-size:14px;cursor:pointer;padding:0 4px;">✕</button>';
  document.body.appendChild(div);
}

function hideNewOrderRefreshBanner() {
  var el = document.getElementById('realtimeNewOrderBanner');
  if (el && el.parentNode) el.parentNode.removeChild(el);
}

function refreshFromRealtimeBanner() {
  hideNewOrderRefreshBanner();
  if (appState.currentTab === 'worksheet') {
    refreshFloorKanban();
  } else if (appState.currentTab === 'orderOnline') {
    fetchOrdersTable('Online');
  } else if (appState.currentTab === 'orderOffline') {
    fetchOrdersTable('Offline');
  } else if (appState.currentTab === 'orderMakloon') {
    fetchOrdersTable('Makloon');
  }
}

function refreshActiveOrderDetailInBackground() {
  var activeModal = window._activeOrderDetailModal;
  if (!activeModal || !activeModal.orderId) return;
  if (window._itemToggleInFlightCount > 0) return;
  var modalOv = document.getElementById('modalOverlay');
  if (!modalOv || !modalOv.classList.contains('active')) return;
  var reqStartedAt = Date.now();
  var targetId = activeModal.orderId || activeModal.nomorOrder;
  google.script.run
    .withSuccessHandler(function(res) {
      if (!window._activeOrderDetailModal) return;
      if (window._itemToggleInFlightCount > 0) return;
      if (window._lastLocalStageMutationAt && window._lastLocalStageMutationAt > reqStartedAt) return;
      if (res && (res.orderId || res.nomorOrder || res.order)) {
        var modalBodyEl = document.querySelector('#modalContainer .modal-body');
        var savedBodyScroll = modalBodyEl ? modalBodyEl.scrollTop : 0;
        var ordData = res.order || res;
        var itemList = (res.items && res.items.length > 0) ? res.items : [ordData.itemDetail || {}];
        var namesetList = res.namesets || (res.order ? res.order.namesets : []) || [];
        renderOrderDetailContent({
          order: ordData,
          items: itemList,
          namesets: namesetList
        });
        var newBodyEl = document.querySelector('#modalContainer .modal-body');
        if (newBodyEl && savedBodyScroll > 0) newBodyEl.scrollTop = savedBodyScroll;
      }
    })
    .withFailureHandler(function() {})
    .apiGetOrderDetails(targetId);
}

var TAB_SYNC_DOMAINS = {
  dashboard: ['dashboard', 'order', 'stage', 'finance', 'inventory'],
  orderOnline: ['order', 'stage', 'finance'],
  orderOffline: ['order', 'stage', 'finance'],
  orderMakloon: ['order', 'stage', 'finance'],
  customers: ['customers', 'order'],
  pricelist: ['master'],
  worksheet: ['stage', 'order'],
  suratJalan: ['stage', 'order', 'finance'],
  cutting: ['inventory', 'stage'],
  inventory: ['inventory', 'order'],
  purchasing: ['inventory', 'finance'],
  finance: ['finance', 'order', 'inventory', 'hrd'],
  invoices: ['finance', 'order'],
  hpp: ['finance', 'master'],
  hrd: ['hrd', 'finance'],
  rejectReport: ['stage'],
  report: ['dashboard', 'order', 'finance', 'stage', 'inventory'],
  activityLog: ['global']
};

var TAB_MUTATION_FN_MAP = {
  worksheet: ['apiCreateSuratJalanBatch', 'apiUpdateSuratJalanBatch', 'apiDeleteSuratJalanBatch', 'apiTerimaSuratJalan', 'apiDeleteKonveksiReturnBatch'],
  suratJalan: ['apiCreateSuratJalanBatch', 'apiUpdateSuratJalanBatch', 'apiDeleteSuratJalanBatch', 'apiTerimaSuratJalan', 'apiDeleteKonveksiReturnBatch', 'apiBayarInvoiceJahit', 'apiSaveQC', 'apiCancelQC', 'apiCancelShipping', 'apiSaveMasterModel', 'apiDeleteMasterModel'],
  rejectReport: ['apiSaveRejectReport', 'apiDeleteRejectReport'],
  cutting: ['apiCuttingKain', 'apiSaveInventoryItem', 'apiDeleteInventoryItem', 'apiAdjustInventoryStock', 'apiUpdateInventoryMutasi', 'apiDeleteInventoryMutasi', 'apiTerimaPO', 'apiSaveOrder', 'apiToggleCuttingFlag'],
  inventory: ['apiSaveInventoryItem', 'apiDeleteInventoryItem', 'apiAdjustInventoryStock', 'apiUpdateInventoryMutasi', 'apiDeleteInventoryMutasi', 'apiCuttingKain', 'apiTerimaPO', 'apiReturOrder', 'apiJualUlangRetur', 'apiMarkReturRusak', 'apiUploadReturPhoto'],
  purchasing: ['apiSavePurchasingPO', 'apiUpdatePurchasingPO', 'apiDeletePurchasingPO', 'apiTerimaPO', 'apiLunasiPO', 'apiSaveSupplier', 'apiSaveInventoryItem', 'apiAdjustInventoryStock', 'apiCuttingKain'],
  finance: ['apiRecordBiaya', 'apiDeleteBiaya', 'apiSavePayment', 'apiUpdateOrderPayment', 'apiDeleteOrderPayment', 'apiLunasiPO', 'apiBayarInvoiceJahit', 'apiSaveMakloonInvoice', 'apiPayMakloonInvoice', 'apiDeleteMakloonInvoice', 'apiProsesKasbon', 'apiLunasiKasbon', 'apiMarkSlipGajiLunas', 'apiBayarCicilan', 'apiSaveOrder', 'apiSavePurchasingPO', 'apiUpdatePurchasingPO', 'apiDeletePurchasingPO'],
  invoices: ['apiSaveOrder', 'apiSavePayment', 'apiUpdateOrderPayment', 'apiDeleteOrderPayment', 'apiCreateSuratJalanBatch', 'apiUpdateSuratJalanBatch', 'apiDeleteSuratJalanBatch', 'apiTerimaSuratJalan', 'apiBayarInvoiceJahit', 'apiSavePurchasingPO', 'apiUpdatePurchasingPO', 'apiDeletePurchasingPO', 'apiLunasiPO', 'apiSaveMakloonInvoice', 'apiPayMakloonInvoice', 'apiDeleteMakloonInvoice'],
  hpp: ['apiSaveHPP', 'apiDeleteHPP', 'apiSavePricelistRule', 'apiDeletePricelistRule', 'apiSaveMasterModel', 'apiDeleteMasterModel'],
  hrd: ['apiAbsenMasuk', 'apiAbsenPulang', 'apiRecordLembur', 'apiAjukanKasbon', 'apiProsesKasbon', 'apiLunasiKasbon', 'apiSaveAdminAbsensiBatch', 'apiDeleteAbsensi', 'apiSaveKaryawan', 'apiDeleteKaryawan', 'apiSaveSlipGaji', 'apiMarkSlipGajiLunas', 'apiDeleteSlipGaji', 'apiSaveCicilan', 'apiBayarCicilan', 'apiDeleteCicilan'],
  customers: ['apiSaveCustomer', 'apiDeleteCustomer', 'apiSaveOrder', 'apiSavePayment', 'apiUpdateOrderPayment', 'apiDeleteOrderPayment'],
  pricelist: ['apiSavePricelistRule', 'apiDeletePricelistRule', 'apiSaveMasterModel', 'apiDeleteMasterModel'],
  report: ['apiSaveOrder', 'apiSavePayment', 'apiUpdateOrderPayment', 'apiDeleteOrderPayment', 'apiRecordBiaya', 'apiDeleteBiaya', 'apiSaveRejectReport', 'apiDeleteRejectReport', 'apiCreateSuratJalanBatch', 'apiTerimaSuratJalan', 'apiBayarInvoiceJahit', 'apiLunasiPO']
};

function shouldRefreshTabForMutation_(tab, domains, fnName) {
  if (!tab || tab === 'settings') return false;
  var fnList = TAB_MUTATION_FN_MAP[tab];
  if (fnList && fnName) {
    return fnList.indexOf(fnName) !== -1;
  }
  var watchKeys = TAB_SYNC_DOMAINS[tab] || ['global'];
  return Array.isArray(domains) && domains.some(function(dk) { return watchKeys.indexOf(dk) !== -1; });
}

window._tabSyncDebounceTimers = window._tabSyncDebounceTimers || {};
function scheduleSilentTabSync_(tab, delayMs) {
  if (!tab || tab === 'settings') return;
  if (typeof document !== 'undefined' && document.hidden) {
    window._pendingHiddenTabSync = tab;
    return;
  }
  if (window._tabSyncDebounceTimers[tab]) {
    clearTimeout(window._tabSyncDebounceTimers[tab]);
  }
  var ms = (typeof delayMs === 'number' && delayMs >= 0) ? delayMs : 380;
  window._tabSyncDebounceTimers[tab] = setTimeout(function() {
    window._tabSyncDebounceTimers[tab] = null;
    silentSyncActiveTabInBackground(tab);
  }, ms);
}

function isUserActivelyTypingInView() {
  var vc = document.getElementById('viewContainer');
  var ae = document.activeElement;
  if (!vc || !ae || !vc.contains(ae)) return false;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName || '');
}

function silentSyncWorksheetInBackground() {
  if (!appState || !appState.token || appState.currentTab !== 'worksheet') return;
  if (typeof google === 'undefined' || !google.script || !google.script.run) return;
  if (window._itemToggleInFlightCount > 0) return;
  if (window.productionActiveTab === 'offline') {
    if (isUserActivelyTypingInView()) return;
    var poId = (window._offlineWorksheetData && window._offlineWorksheetData.selectedPO) ? window._offlineWorksheetData.selectedPO.orderId : '';
    var savedScrollOff = window.scrollY || 0;
    google.script.run
      .withSuccessHandler(function(res) {
        if (!res || !res.selectedPO || appState.currentTab !== 'worksheet' || window.productionActiveTab !== 'offline') return;
        if (typeof renderOfflineWorksheetContent === 'function') {
          renderOfflineWorksheetContent(res);
          window.scrollTo(0, savedScrollOff);
        }
      })
      .withFailureHandler(function() {})
      .apiGetProductionWorksheetOffline(poId, appState.token);
    return;
  }

  var reqStartedAt = Date.now();
  var savedScrollY = window.scrollY || 0;
  google.script.run
    .withSuccessHandler(function(res) {
      if (!res || appState.currentTab !== 'worksheet') return;
      if (window._itemToggleInFlightCount > 0) return;
      if (window._lastLocalStageMutationAt && window._lastLocalStageMutationAt > reqStartedAt) return;
      window.rawFloorOrders = res.orders || [];
      recalculateFloorKPIDynamically();
      applyFloorFilters();
      window.scrollTo(0, savedScrollY);
      if (window._activeOrderDetailModal) {
        refreshActiveOrderDetailInBackground();
      }
    })
    .withFailureHandler(function() {})
    .apiGetProductionWorksheet({}, appState.token);
}

function silentSyncActiveTabInBackground(tab) {
  if (!appState || !appState.token || appState.currentTab !== tab) return;
  if (tab === 'settings') return;
  if (isUserActivelyTypingInView()) return;

  if (tab === 'worksheet') {
    silentSyncWorksheetInBackground();
    return;
  }

  if (tab === 'dashboard') {
    if (typeof fetchDashboardAnalytics === 'function') {
      fetchDashboardAnalytics(window.currentDashPeriod || '30days');
    }
    if (typeof callBackend === 'function' && typeof renderDashboardRecent === 'function') {
      callBackend('apiGetOrders', { pageSize: 5 }).then(function(r) {
        if (r && r.items && appState.currentTab === 'dashboard') renderDashboardRecent(r.items);
      }).catch(function() {});
    }
    return;
  }

  if (tab === 'orderOnline' || tab === 'orderOffline' || tab === 'orderMakloon') {
    hideNewOrderRefreshBanner();
    var tipe = (tab === 'orderOffline') ? 'Offline' : ((tab === 'orderMakloon') ? 'Makloon' : 'Online');
    if (tipe === 'Makloon' && window.makloonSubTab === 'sj' && typeof loadMakloonSuratJalanBox === 'function') {
      loadMakloonSuratJalanBox();
    } else if (typeof fetchOrdersTable === 'function') {
      fetchOrdersTable(tipe);
    }
    return;
  }

  var vc = document.getElementById('viewContainer');
  var savedScroll = window.scrollY || 0;
  var p = null;

  if (tab === 'customers' && typeof fetchCustomersTable === 'function') {
    var crmQEl = document.getElementById('crmSearchInput');
    p = fetchCustomersTable(crmQEl ? crmQEl.value : '');
  } else if (tab === 'report' && typeof fetchReportData === 'function') {
    p = fetchReportData(window.currentReportPeriod || '30days');
  } else if (tab === 'activityLog' && typeof fetchActivityLogsTable === 'function') {
    p = fetchActivityLogsTable();
  } else {
    var silentViewLoaders = {
      suratJalan: typeof loadSuratJalanView === 'function' ? loadSuratJalanView : null,
      rejectReport: typeof loadRejectReportView === 'function' ? loadRejectReportView : null,
      cutting: typeof loadCuttingView === 'function' ? loadCuttingView : null,
      inventory: typeof loadInventoryView === 'function' ? loadInventoryView : null,
      purchasing: typeof loadPurchasingView === 'function' ? loadPurchasingView : null,
      finance: typeof loadFinanceView === 'function' ? loadFinanceView : null,
      invoices: typeof loadInvoicesHubView === 'function' ? loadInvoicesHubView : null,
      hpp: typeof loadHPPView === 'function' ? loadHPPView : null,
      hrd: typeof loadHRDView === 'function' ? loadHRDView : null,
      pricelist: typeof loadPricelistView === 'function' ? loadPricelistView : null
    };
    var loaderFn = silentViewLoaders[tab];
    if (loaderFn && vc) {
      p = loaderFn(vc, true);
    } else if (typeof renderActiveView === 'function' && TAB_SYNC_DOMAINS[tab]) {
      p = renderActiveView(tab);
    }
  }

  if (p && typeof p.then === 'function') {
    p.then(function() {
      if (appState.currentTab === tab) window.scrollTo(0, savedScroll);
    }).catch(function() {});
  } else if (TAB_SYNC_DOMAINS[tab]) {
    setTimeout(function() {
      if (appState.currentTab === tab) window.scrollTo(0, savedScroll);
    }, 120);
  }
}

// ============================================================================
// COLLABORATIVE REALTIME ENGINE (ABLY WEBSOCKET + DELTA PATCH + RECOVERY)
// ============================================================================
window._arteesRealtime = window._arteesRealtime || {
  client: null,
  userId: '',
  role: '',
  wsState: 'initialized',
  subscribedChannels: [],
  seenIds: {},
  seenIdOrder: [],
  lastSeqByChannel: {},
  highestSeq: 0,
  catchupInFlight: false,
  onlineRefreshTimer: null
};

function recordInitialRealtimeSeq(channel, seqVal) {
  var seqNum = Number(seqVal) || 0;
  if (seqNum <= 0) return;
  var rt = window._arteesRealtime;
  if (!rt.lastSeqByChannel[channel] || seqNum > rt.lastSeqByChannel[channel]) {
    rt.lastSeqByChannel[channel] = seqNum;
  }
  if (seqNum > rt.highestSeq) rt.highestSeq = seqNum;
}

function getAllowedChannelsClient(role) {
  var r = String(role || '').toUpperCase().trim();
  if (
    r === 'OWNER' || r === 'SUPERADMIN' || r === 'ADMIN' ||
    r === 'ADMIN_OPERASIONAL' || r === 'ADMIN_ORDER' || r === 'OPERASIONAL' ||
    r === 'KEPALA_PRODUKSI' || r === 'KEPALA PRODUKSI' || r === 'FINANCE'
  ) {
    return ['artees:ws:online', 'artees:ws:offline', 'artees:domain:stage', 'artees:domain:ops', 'artees:domain:finance'];
  }
  if (r === 'SUBLIM' || r === 'QC' || r === 'PACKING') {
    return ['artees:ws:online', 'artees:ws:offline', 'artees:domain:stage'];
  }
  if (r === 'CUTTING') {
    return ['artees:ws:online', 'artees:domain:stage', 'artees:domain:ops'];
  }
  if (r === 'HRD') {
    return ['artees:domain:ops'];
  }
  return ['artees:ws:online'];
}

function destroyAblyRealtimeClient() {
  var rt = window._arteesRealtime;
  if (rt && rt.client) {
    try { rt.client.close(); } catch (_e) {}
    rt.client = null;
  }
  if (rt) {
    rt.wsState = 'closed';
    rt.subscribedChannels = [];
    rt.userId = '';
    rt.role = '';
  }
}

function scheduleFloorDeltaRender() {
  var rt = window._arteesRealtime;
  if (rt.onlineRefreshTimer) return;
  rt.onlineRefreshTimer = setTimeout(function() {
    rt.onlineRefreshTimer = null;
    if (appState.currentTab !== 'worksheet' || window.productionActiveTab === 'offline') return;
    if (window._itemToggleInFlightCount > 0) return;
    var savedScrollY = window.scrollY || 0;
    if (typeof applyFloorFilters === 'function') applyFloorFilters();
    window.scrollTo(0, savedScrollY);
  }, 45);
}

function applyOnlineWorksheetDelta(evt) {
  if (!evt || !evt.type) return;
  if (!Array.isArray(window.rawFloorOrders)) return;
  var p = evt.payload || {};
  var targetOrderId = p.orderId || evt.orderId;
  if (!targetOrderId) return;

  var idx = -1;
  for (var i = 0; i < window.rawFloorOrders.length; i++) {
    if (window.rawFloorOrders[i].orderId === targetOrderId) {
      idx = i;
      break;
    }
  }

  if (evt.type === 'ORDER_DELETE') {
    if (idx !== -1) {
      window.rawFloorOrders.splice(idx, 1);
      scheduleFloorDeltaRender();
    }
    return;
  }

  if (evt.type === 'ORDER_UPSERT' && p.orderSnapshot) {
    var snap = p.orderSnapshot;
    if (idx !== -1) {
      // Preserve financial fields already loaded by authorized Owner/Admin UI if present
      var prev = window.rawFloorOrders[idx];
      if (snap.totalTagihan === null && prev.totalTagihan !== null) snap.totalTagihan = prev.totalTagihan;
      if (snap.sisaTagihan === null && prev.sisaTagihan !== null) snap.sisaTagihan = prev.sisaTagihan;
      if ((!snap.nomorWa || snap.nomorWa === '-') && prev.nomorWa && prev.nomorWa !== '-') snap.nomorWa = prev.nomorWa;
      window.rawFloorOrders[idx] = snap;
    } else {
      window.rawFloorOrders.unshift(snap);
    }
    scheduleFloorDeltaRender();
    if (window._activeOrderDetailModal && window._activeOrderDetailModal.orderId === targetOrderId) {
      if (typeof refreshActiveOrderDetailInBackground === 'function') refreshActiveOrderDetailInBackground();
    }
    return;
  }

  if (idx === -1) return;
  var ord = window.rawFloorOrders[idx];

  if (evt.type === 'ONLINE_DESAIN_PATCH') {
    if (!p.itemId) {
      ord.desainSent = !!p.desainSent;
      (ord.allItems || []).forEach(function(it) {
        (it.unitStates || []).forEach(function(u) { u.desainSent = !!p.desainSent; });
      });
    } else {
      (ord.allItems || []).forEach(function(it) {
        if (it.itemId === p.itemId) {
          (it.unitStates || []).forEach(function(u) { u.desainSent = !!p.desainSent; });
        }
        (it.unitStates || []).forEach(function(u) {
          if (u.unitId === p.itemId) u.desainSent = !!p.desainSent;
        });
      });
      if (ord.itemDetail && ord.itemDetail.itemId === p.itemId) {
        (ord.itemDetail.unitStates || []).forEach(function(u) { u.desainSent = !!p.desainSent; });
      }
    }
  } else if (evt.type === 'ONLINE_CUTTING_PATCH') {
    ord.cuttingDone = !!p.cuttingDone;
  } else if (evt.type === 'ONLINE_MAKLOON_PART_PATCH') {
    if (!ord.makloonParts) ord.makloonParts = { print: {}, qc: {} };
    if (!ord.makloonParts[p.stage]) ord.makloonParts[p.stage] = {};
    if (p.done) ord.makloonParts[p.stage][p.part] = true;
    else delete ord.makloonParts[p.stage][p.part];
  } else if (evt.type === 'ONLINE_SUBLIM_PATCH' && p.sublim) {
    ord.sublim = p.sublim;
  } else if (evt.type === 'ONLINE_QC_PATCH' && p.qc) {
    ord.qc = p.qc;
  } else if (evt.type === 'ONLINE_SHIPPING_PATCH' && p.statusOrder) {
    ord.statusOrder = p.statusOrder;
  } else if (evt.type === 'ONLINE_ITEM_PROGRESS_PATCH') {
    var applyItemProg = function(it) {
      if (!it || it.itemId !== p.itemId) return;
      if (Array.isArray(it.unitStates) && it.unitStates[p.unitIndex]) {
        it.unitStates[p.unitIndex].stageProgress = p.progress;
      }
      if (it.unitStates && it.unitStates.length > 0) {
        var sCnt = 0, qCnt = 0, pCnt = 0;
        for (var u = 0; u < it.unitStates.length; u++) {
          var sp = it.unitStates[u].stageProgress || {};
          if (sp.sublim) sCnt++;
          if (sp.qc) qCnt++;
          if (sp.packing) pCnt++;
        }
        it.unitCounts = { sublim: sCnt, qc: qCnt, packing: pCnt, any: (sCnt > 0 || qCnt > 0 || pCnt > 0) };
      } else {
        it.stageProgress = p.progress;
      }
    };
    (ord.allItems || []).forEach(applyItemProg);
    applyItemProg(ord.itemDetail);
    if (p.summary) ord.itemProgressSummary = p.summary;
    if (p.statusOrder) ord.statusOrder = p.statusOrder;
  }

  scheduleFloorDeltaRender();
  if (window._activeOrderDetailModal && window._activeOrderDetailModal.orderId === targetOrderId) {
    if (typeof refreshActiveOrderDetailInBackground === 'function') refreshActiveOrderDetailInBackground();
  }
}

function applyOfflineWorksheetDelta(evt) {
  if (!evt || !evt.type) return;
  var p = evt.payload || {};
  if (evt.type === 'OFFLINE_ORDER_UPSERT' || evt.type === 'OFFLINE_ORDER_DELETE') {
    if (appState.currentTab === 'worksheet' && window.productionActiveTab === 'offline') {
      if (!isUserActivelyTypingInView()) {
        var curPoId = (window._offlineWorksheetData && window._offlineWorksheetData.selectedPO) ? window._offlineWorksheetData.selectedPO.orderId : '';
        callBackend('apiGetProductionWorksheetOffline', curPoId).then(function(res) {
          if (!res || appState.currentTab !== 'worksheet' || window.productionActiveTab !== 'offline') return;
          if (typeof renderOfflineWorksheetContent === 'function') renderOfflineWorksheetContent(res);
        });
      }
    }
    return;
  }

  if (evt.type !== 'OFFLINE_PLAYER_STEP') return;
  var d = window._offlineWorksheetData;
  if (!d || !d.selectedPO) return;

  if (p.poCompleted && d.selectedPO.orderId === p.orderId) {
    if (appState.currentTab === 'worksheet' && window.productionActiveTab === 'offline') {
      loadProductionWorksheetOfflineView(document.getElementById('viewContainer'), '');
    }
    return;
  }
  if (d.selectedPO.orderId !== p.orderId) return;

  var stepKey = p.stepKey;
  var propKey = stepKey === 'sublim' ? 'stepSublim' : (stepKey === 'qc' ? 'stepQC' : 'stepPacking');
  var cls = stepKey === 'sublim' ? 'done-sublim' : (stepKey === 'qc' ? 'done-qc' : 'done-pack');
  var okText = stepKey === 'sublim' ? '✔ SUBLIM OK' : (stepKey === 'qc' ? '✔ QC OK' : '✔ PACKING OK');
  var offText = stepKey === 'sublim' ? '○ Sublim' : (stepKey === 'qc' ? '○ Cek QC' : '○ Packing');

  var players = d.selectedPO.players || [];
  var changed = false;
  for (var i = 0; i < players.length; i++) {
    if (players[i].namesetId === p.namesetId) {
      if (players[i][propKey] !== !!p.done) {
        players[i][propKey] = !!p.done;
        changed = true;
      }
      break;
    }
  }
  if (!changed) return;

  // Patch ONLY the affected player step button in DOM (zero table rebuild)
  var body = document.getElementById('offlineWorksheetBody');
  if (body) {
    var btns = body.querySelectorAll('button.btn-step-toggle');
    for (var b = 0; b < btns.length; b++) {
      var oc = btns[b].getAttribute('onclick') || '';
      if (oc.indexOf("'" + p.namesetId + "'") !== -1 && oc.indexOf("'" + stepKey + "'") !== -1) {
        if (p.done) btns[b].classList.add(cls);
        else btns[b].classList.remove(cls);
        btns[b].innerHTML = p.done ? okText : offText;
        break;
      }
    }
  }
  if (typeof updateOfflineMetricsStrip_ === 'function') {
    updateOfflineMetricsStrip_();
  }
}

function notifyNewOrderIfNeeded_(evt) {
  if (!evt || evt.type !== 'ORDER_UPSERT') return;
  var p = evt.payload || {};
  if (p.isEdit !== false) return;

  var myUid = (typeof appState !== 'undefined' && appState && appState.user && appState.user.userId)
    ? String(appState.user.userId)
    : '';
  if (evt.actorUserId && myUid && String(evt.actorUserId) === myUid) return;

  var orderId = String(p.orderId || evt.orderId || '');
  if (!orderId) return;

  var rt = window._arteesRealtime;
  rt.notifiedNewOrders = rt.notifiedNewOrders || {};
  if (rt.notifiedNewOrders[orderId]) return;
  rt.notifiedNewOrders[orderId] = Date.now();

  if (typeof playNewOrderNotifySound_ === 'function') {
    playNewOrderNotifySound_();
  }
  var snap = p.orderSnapshot || {};
  var noOrd = snap.nomorOrder || orderId;
  var cust = snap.namaPelanggan ? (' • ' + snap.namaPelanggan) : '';
  if (typeof showToast === 'function') {
    showToast('🆕 Order Baru Masuk: ' + noOrd + cust, 'success');
  }
}

function handleRealtimeEventMessage(evt, isCatchup) {
  if (!evt || !evt.eventId) return;
  var rt = window._arteesRealtime;
  if (rt.seenIds[evt.eventId]) return;

  // Deduplication cache (bounded at 400 IDs)
  rt.seenIds[evt.eventId] = true;
  rt.seenIdOrder.push(evt.eventId);
  if (rt.seenIdOrder.length > 400) {
    var oldestId = rt.seenIdOrder.shift();
    if (oldestId) delete rt.seenIds[oldestId];
  }

  var ch = evt.channel || 'artees:ws:online';
  var seq = Number(evt.seq) || 0;
  var prevSeq = Number(rt.lastSeqByChannel[ch]) || 0;
  if (seq > 0) {
    if (prevSeq > 0 && seq <= prevSeq) return;
    rt.lastSeqByChannel[ch] = seq;
    if (seq > rt.highestSeq) rt.highestSeq = seq;
  }

  if (!isCatchup && evt.type === 'ORDER_UPSERT') {
    notifyNewOrderIfNeeded_(evt);
  }

  // Skip self-triggered redundant UI churn only on same user's immediate tab if needed,
  // but applying idempotent patches ensures consistency across multiple tabs of same user too!
  if (ch === 'artees:ws:online') {
    applyOnlineWorksheetDelta(evt);
    return;
  }
  if (ch === 'artees:ws:offline') {
    applyOfflineWorksheetDelta(evt);
    return;
  }

  // Domain sync notifications for non-worksheet tabs (Surat Jalan, Finance, Customers, Inventory, Master, Dashboard)
  var p = evt.payload || {};
  var domains = Array.isArray(p.domains) ? p.domains : [];
  if (domains.indexOf('master') !== -1) {
    window.cachedPricelistRules = null;
    window.cachedMasterModels = null;
    window._pricelistLoadedAt = 0;
  }
  var curTab = appState.currentTab;
  if (!curTab || curTab === 'settings') return;
  if (curTab === 'worksheet') {
    if (shouldRefreshTabForMutation_('worksheet', domains, p.fn)) {
      silentSyncWorksheetInBackground();
    }
    return;
  }
  if (shouldRefreshTabForMutation_(curTab, domains, p.fn)) {
    scheduleSilentTabSync_(curTab, 380);
  }
}

function runRealtimeCatchupRecovery() {
  var rt = window._arteesRealtime;
  if (!appState || !appState.token || rt.catchupInFlight) return;
  rt.catchupInFlight = true;
  var chans = (rt.subscribedChannels || []).join(',');
  fetch('/api/realtime/catchup?sinceSeq=' + encodeURIComponent(String(rt.highestSeq || 0)) + '&channels=' + encodeURIComponent(chans), {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + appState.token },
    credentials: 'include'
  })
    .then(function(r) { return r.ok ? r.json() : null; })
    .then(function(data) {
      rt.catchupInFlight = false;
      if (!data) return;
      if (Array.isArray(data.events)) {
        for (var i = 0; i < data.events.length; i++) {
          handleRealtimeEventMessage(data.events[i], true);
        }
      }
      if (data.needsFullSync && appState.currentTab) {
        silentSyncActiveTabInBackground(appState.currentTab);
      }
    })
    .catch(function() {
      rt.catchupInFlight = false;
    });
}

function initAblyRealtimeClient() {
  var rt = window._arteesRealtime;
  if (!appState || !appState.token || !appState.user) return;
  if (typeof window.Ably === 'undefined' || !window.Ably.Realtime) return;

  var uid = String(appState.user.userId || '');
  var role = String(appState.user.role || '');
  if (rt.client && rt.userId === uid && rt.role === role) return;
  destroyAblyRealtimeClient();

  rt.userId = uid;
  rt.role = role;
  var channels = getAllowedChannelsClient(role);
  rt.subscribedChannels = channels;

  try {
    var client = new window.Ably.Realtime({
      clientId: uid,
      authCallback: function(tokenParams, callback) {
        if (!appState || !appState.token) {
          callback(new Error('Sesi belum login'), null);
          return;
        }
        fetch('/api/realtime/token', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer ' + appState.token
          },
          body: JSON.stringify({ tokenParams: tokenParams })
        })
          .then(function(resp) {
            return resp.json().catch(function() { return {}; }).then(function(data) {
              if (!resp.ok) {
                throw new Error((data && data.error) || ('Token request HTTP ' + resp.status));
              }
              return data;
            });
          })
          .then(function(tokenRequest) {
            callback(null, tokenRequest);
          })
          .catch(function(err) {
            console.warn('[AblyAuthCallbackError]', err);
            callback(err, null);
          });
      },
      autoConnect: true,
      disconnectedRetryTimeout: 5000,
      suspendedRetryTimeout: 15000
    });

    client.connection.on(function(stateChange) {
      rt.wsState = stateChange.current || 'unknown';
      if (stateChange.current === 'connected') {
        console.info('[ARTEES Realtime] Ably WebSocket connected (' + channels.length + ' channels)');
        if (stateChange.previous && stateChange.previous !== 'initialized' && stateChange.previous !== 'connecting' && !stateChange.resumed) {
          runRealtimeCatchupRecovery();
        }
      } else if (stateChange.current === 'disconnected' || stateChange.current === 'suspended' || stateChange.current === 'failed') {
        console.warn('[ARTEES Realtime] Ably state:', stateChange.current, stateChange.reason ? (stateChange.reason.message || stateChange.reason) : '');
      }
    });

    channels.forEach(function(chName) {
      var ch = client.channels.get(chName);
      ch.subscribe(function(msg) {
        if (msg && msg.data) {
          handleRealtimeEventMessage(msg.data);
        }
      });
    });

    rt.client = client;
  } catch (err) {
    console.error('[AblyClientInitError]', err);
    rt.wsState = 'failed';
  }
}

function initRealtimeSyncWatcher() {
  initAblyRealtimeClient();

  if (!window._arteesVisHooked) {
    window._arteesVisHooked = true;
    document.addEventListener('visibilitychange', function() {
      if (!document.hidden && appState && appState.token) {
        var rt = window._arteesRealtime;
        if (!rt.client && typeof window.Ably !== 'undefined') {
          initAblyRealtimeClient();
        } else if (rt.client && rt.wsState !== 'connected') {
          try { rt.client.connect(); } catch (_e) {}
          runRealtimeCatchupRecovery();
        }
        if (window._pendingHiddenTabSync && window._pendingHiddenTabSync === appState.currentTab) {
          var pendingTab = window._pendingHiddenTabSync;
          window._pendingHiddenTabSync = '';
          scheduleSilentTabSync_(pendingTab, 120);
        }
      }
    });
  }

  if (window._realtimeSyncInterval) return;
  window._lastSyncStageRev = null;
  window._lastSyncOrderRev = null;
  window._lastSyncDomains = null;
  window._realtimeSyncInFlight = false;

  // Fallback polling (28 detik) — HANYA berjalan jika WebSocket Ably terputus / gagal.
  // Saat Ably 'connected', 0 query database dilakukan!
  window._realtimeSyncInterval = setInterval(function() {
    var rt = window._arteesRealtime;
    if (rt && rt.wsState === 'connected') return;
    if (document.hidden) return;
    if (!appState || !appState.token) return;
    var shell = document.getElementById('appShell');
    if (shell && shell.style.display === 'none') return;
    var tab = appState.currentTab;
    if (!TAB_SYNC_DOMAINS[tab]) return;
    var modalOv = document.getElementById('modalOverlay');
    var hasModalOpen = !!(modalOv && modalOv.classList.contains('active'));
    if (hasModalOpen && !window._activeOrderDetailModal) return;
    if (window._realtimeSyncInFlight || window._itemToggleInFlightCount > 0) return;
    if (typeof google === 'undefined' || !google.script || !google.script.run) return;

    window._realtimeSyncInFlight = true;
    google.script.run
      .withSuccessHandler(function(status) {
        window._realtimeSyncInFlight = false;
        if (!status) return;
        var domains = status.domains || {
          global: status.globalRev || '0',
          stage: status.stageRev || '0',
          order: status.orderRev || '0'
        };
        if (window._lastSyncDomains === null) {
          window._lastSyncStageRev = status.stageRev;
          window._lastSyncOrderRev = status.orderRev;
          window._lastSyncDomains = domains;
          return;
        }
        var watchKeys = TAB_SYNC_DOMAINS[appState.currentTab] || ['global'];
        var changed = false;
        for (var i = 0; i < watchKeys.length; i++) {
          var k = watchKeys[i];
          if ((domains[k] || '0') !== (window._lastSyncDomains[k] || '0')) {
            changed = true;
            break;
          }
        }
        if ((domains.master || '0') !== (window._lastSyncDomains.master || '0')) {
          window.cachedPricelistRules = null;
          window.cachedMasterModels = null;
          window._pricelistLoadedAt = 0;
        }
        window._lastSyncOrderRev = status.orderRev;
        window._lastSyncStageRev = status.stageRev;
        window._lastSyncDomains = domains;

        if (changed) {
          silentSyncActiveTabInBackground(appState.currentTab);
        }
      })
      .withFailureHandler(function() {
        window._realtimeSyncInFlight = false;
      })
      .apiGetWorksheetSyncStatus(appState.token);
  }, 28000);
}

// QC Modal
function openQCModal(orderId, totalPcs, nomorOrder) {
  var content = 
    '<div class="modal-card" style="max-width:450px;">' +
      '<div class="modal-header">' +
        '<h3>Inspeksi QC Hasil Press: ' + (nomorOrder || '') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveQC(event, \'' + orderId + '\', \'' + (nomorOrder || '') + '\')">' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Jumlah Hasil Pemeriksaan (PCS) *</label>' +
            '<input type="number" id="qcPeriksa" class="input-control" style="width:100%;" required value="' + totalPcs + '" oninput="recalcQCSiap()">' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Jumlah Reject / Cacat (PCS)</label>' +
            '<input type="number" id="qcReject" class="input-control" style="width:100%;" min="0" value="0" oninput="recalcQCSiap()">' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Alasan Reject (Jika Ada)</label>' +
            '<input type="text" id="qcAlasan" class="input-control" style="width:100%;" placeholder="Ghosting / Noda tinta / Garis">' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Jumlah Siap Dikirim ke Konveksi</label>' +
            '<input type="text" id="qcSiapDisp" class="input-control" style="width:100%;font-weight:700;background:#f8fafc;" readonly value="' + totalPcs + ' PCS">' +
          '</div>' +
          '<div class="modal-footer" style="padding:16px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveQCSubmit">Simpan QC</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';

  openModal(content);
}

function recalcQCSiap() {
  var p = parseInt(document.getElementById('qcPeriksa').value, 10) || 0;
  var r = parseInt(document.getElementById('qcReject').value, 10) || 0;
  var siap = Math.max(0, p - r);
  document.getElementById('qcSiapDisp').value = siap + ' PCS';
}

function handleSaveQC(e, orderId, nomorOrder) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveQCSubmit');
  var payload = {
    orderId: orderId,
    nomorOrder: nomorOrder || '',
    jumlahDiperiksa: document.getElementById('qcPeriksa').value,
    jumlahReject: document.getElementById('qcReject').value,
    alasanReject: document.getElementById('qcAlasan').value
  };

  callBackend('apiSaveQC', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    refreshFloorKanban();
  });
}

// Konveksi Kirim Modal
function openKirimKonveksiModal(orderId, siapJahit) {
  var content = 
    '<div class="modal-card" style="max-width:450px;">' +
      '<div class="modal-header">' +
        '<h3>Kirim Bahan ke Penjahit Konveksi</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveKirimKonveksi(event, \'' + orderId + '\')">' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Mitra Konveksi Penjahit *</label>' +
            '<input type="text" id="knvNama" class="input-control" style="width:100%;" placeholder="Konveksi Berkah / Bu Ani" required>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Jumlah PCS Dikirim * (Acuan QC: ' + siapJahit + ' PCS)</label>' +
            '<input type="number" id="knvJmlKirim" class="input-control" style="width:100%;" min="1" value="' + siapJahit + '" required>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Tarif Jahit per PCS (Rp)</label>' +
            '<input type="number" id="knvTarif" class="input-control" style="width:100%;" min="0" value="12000">' +
          '</div>' +
          '<div class="modal-footer" style="padding:16px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveKirimKnv">Kirimkan Bahan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';

  openModal(content);
}

function handleSaveKirimKonveksi(e, orderId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveKirimKnv');
  var payload = {
    orderId: orderId,
    konveksiNama: document.getElementById('knvNama').value,
    jumlahAktualKirim: document.getElementById('knvJmlKirim').value,
    tarifJahitPerPcs: document.getElementById('knvTarif').value
  };

  callBackend('apiKirimKonveksi', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadProductionWorksheetView(document.getElementById('viewContainer'));
  });
}

// Konveksi Kembali Modal
function openKembaliKonveksiModal(orderId, totalKirim, totalKembali) {
  var sisa = Math.max(0, totalKirim - totalKembali);
  var content = 
    '<div class="modal-card" style="max-width:450px;">' +
      '<div class="modal-header">' +
        '<h3>Penerimaan Pakaian Jadi dari Konveksi</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveKembaliKonveksi(event, \'' + orderId + '\', ' + totalKirim + ', ' + totalKembali + ')">' +
          '<p style="margin-bottom:12px;font-size:13px;">Total Dikirim: <strong>' + totalKirim + ' PCS</strong> | Sudah Kembali: <strong>' + totalKembali + ' PCS</strong><br>Sisa Belum Dijahit: <strong style="color:#dc2626;">' + sisa + ' PCS</strong></p>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Jumlah PCS Selesai Diterima Kembali *</label>' +
            '<input type="number" id="kmbJml" class="input-control" style="width:100%;" min="1" max="' + (sisa > 0 ? sisa : 9999) + '" value="' + (sisa > 0 ? sisa : '') + '" required>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Tarif Ongkos Jahit per PCS (Rp)</label>' +
            '<input type="number" id="kmbTarif" class="input-control" style="width:100%;" value="12000" required>' +
          '</div>' +
          '<div class="modal-footer" style="padding:16px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveKmbKnv">Catat Penerimaan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';

  openModal(content);
}

function handleSaveKembaliKonveksi(e, orderId, totalKirim, totalKembali) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveKmbKnv');
  var payload = {
    orderId: orderId,
    jumlahKembali: document.getElementById('kmbJml').value,
    tarifJahitPerPcs: document.getElementById('kmbTarif').value,
    totalKirim: totalKirim,
    totalSudahKembali: totalKembali
  };

  callBackend('apiTerimaKonveksi', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadProductionWorksheetView(document.getElementById('viewContainer'));
  });
}

// Packing Selesai
function prosesPackingSelesai(orderId, totalOrder, totalKembali) {
  if (totalKembali < totalOrder) {
    showToast('DITOLAK: Pakaian jadi dari konveksi baru ' + totalKembali + ' dari ' + totalOrder + ' PCS. Sesuai aturan Artees, dilarang kirim parsial ke pelanggan!', 'error');
    return;
  }

  if (confirm('Pesanan telah 100% lengkap (' + totalKembali + ' PCS). Konfirmasi pesanan siap dikemas dan diserahkan ke kurir?')) {
    callBackend('apiPackingPengiriman', { orderId: orderId, totalPcsKembali: totalKembali }).then(function(res) {
      showToast(res.message, 'success');
      loadProductionWorksheetView(document.getElementById('viewContainer'));
    });
  }
}

// Cutting Modal
function updateCuttingModalStockInfo() {
  var sel = document.getElementById('cutBarangId');
  var info = document.getElementById('cutStokInfo');
  var jmlInput = document.getElementById('cutJmlKg');
  if (!sel || !info) return;
  var kainList = window.cachedCuttingKainList || [];
  var found = null;
  for (var i = 0; i < kainList.length; i++) {
    if (kainList[i].barangId === sel.value) { found = kainList[i]; break; }
  }
  if (found) {
    info.innerHTML = 'Sisa stok fisik tersedia: <strong style="color:' + (found.stok <= 20 ? '#dc2626' : '#16a34a') + ';">' + found.stok + ' ' + (found.satuan || 'Kg') + '</strong>';
    if (jmlInput) jmlInput.max = found.stok;
  } else {
    info.textContent = '';
  }
}

function openCuttingModal(barangId, namaBarang) {
  var kainList = window.cachedCuttingKainList || [];
  var kainOptions = '';
  if (kainList.length > 0) {
    kainOptions = kainList.map(function(it) {
      return '<option value="' + it.barangId + '"' + (barangId === it.barangId ? ' selected' : '') + '>' + it.namaBarang + ' (Sisa: ' + it.stok + ' ' + (it.satuan || 'Kg') + ')</option>';
    }).join('');
  } else {
    kainOptions =
      '<option value="BRG-001"' + (barangId === 'BRG-001' ? ' selected' : '') + '>Dryfit Milano (Kg)</option>' +
      '<option value="BRG-002"' + (barangId === 'BRG-002' ? ' selected' : '') + '>Polylux (Kg)</option>' +
      '<option value="BRG-003"' + (barangId === 'BRG-003' ? ' selected' : '') + '>Dryfit Premium (Kg)</option>';
  }

  var activeOrders = window.cachedCuttingActiveOrders || [];
  var orderOptions = '<option value="">-- Cutting Umum / Isi Manual --</option>' + activeOrders.map(function(o) {
    return '<option value="' + o.nomorOrder + '">' + o.nomorOrder + ' — ' + o.pelanggan + ' (' + o.totalPcs + ' Pcs)</option>';
  }).join('');

  var content =
    '<div class="modal-card" style="max-width:480px;">' +
      '<div class="modal-header">' +
        '<h3>Catat Pengeluaran Kain (Cutting)</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveCutting(event)">' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Jenis Kain *</label>' +
            '<select id="cutBarangId" class="select-control" style="width:100%;" onchange="updateCuttingModalStockInfo()">' +
              kainOptions +
            '</select>' +
            '<div id="cutStokInfo" style="font-size:11px;margin-top:4px;color:var(--text-muted);"></div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Jumlah Keluar (Kg) *</label>' +
              '<input type="number" id="cutJmlKg" class="input-control" style="width:100%;" step="0.1" min="0.1" required placeholder="Contoh: 15.5">' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Estimasi Hasil (Pcs)</label>' +
              '<input type="number" id="cutEstPcs" class="input-control" style="width:100%;" min="0" placeholder="Opsional, misal: 45">' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Kaitkan No. Order Aktif (Opsional)</label>' +
            '<select id="cutOrderId" class="select-control" style="width:100%;">' +
              orderOptions +
            '</select>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan / Keterangan</label>' +
            '<input type="text" id="cutCatatan" class="input-control" style="width:100%;" placeholder="Contoh: Cutting jersey tim fullprint">' +
          '</div>' +
          '<div class="modal-footer" style="padding:16px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveCutting">Potong Stok Fisik</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';

  openModal(content);
  updateCuttingModalStockInfo();
}

function handleSaveCutting(e) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveCutting');
  var estPcs = document.getElementById('cutEstPcs') ? document.getElementById('cutEstPcs').value : '';
  var catatanRaw = document.getElementById('cutCatatan').value || '';
  var catatanFinal = catatanRaw;
  if (estPcs && parseInt(estPcs, 10) > 0) {
    catatanFinal = (catatanRaw ? catatanRaw + ' • ' : '') + 'Est. Hasil: ' + estPcs + ' Pcs';
  }
  var orderVal = document.getElementById('cutOrderId') ? document.getElementById('cutOrderId').value : '';

  var payload = {
    barangId: document.getElementById('cutBarangId').value,
    jumlahKg: document.getElementById('cutJmlKg').value,
    orderId: orderVal || 'Cutting Produksi',
    catatan: catatanFinal || 'Penggunaan kain untuk produksi jersey'
  };

  callBackend('apiCuttingKain', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadCuttingView(document.getElementById('viewContainer'));
  });
}

// Purchasing Confirmation
function konfirmasiTerimaBarang(poId, noPO) {
  if (confirm('Konfirmasi penerimaan LENGKAP untuk PO ' + noPO + '? Stok fisik inventaris akan otomatis bertambah.')) {
    callBackend('apiTerimaPO', poId).then(function(res) {
      showToast(res.message, 'success');
      loadPurchasingView(document.getElementById('viewContainer'));
    });
  }
}

// ============================================================================
// EDIT & HAPUS CONTROLLERS (ORDER, INVENTARIS, PURCHASING, KEUANGAN, HPP, USER)
// ============================================================================

// 1. EDIT & HAPUS ORDER (MEMBUKA FORM LENGKAP SEPERTI INPUT ORDER)
function openEditOrderModal(orderId) {
  if (!getStagePermissions().canSeeFinance) {
    showToast('Akses ditolak: Hanya Owner dan Admin yang boleh mengedit pesanan.', 'error');
    return;
  }
  showToast('Memuat rincian lengkap pesanan...', 'info');
  callBackend('apiGetOrderDetails', orderId).then(function(res) {
    if (!res || !res.order) {
      showToast('Data pesanan tidak ditemukan.', 'error');
      return;
    }
    openOrderModal(res.order.tipeOrder || 'Online', res);
  });
}

function renderEditOrderForm(ord) {
  var isOnline = (ord.tipeOrder === 'Online');
  var content =
    '<div class="modal-card" style="max-width:650px;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">Edit Pesanan: ' + (ord.nomorOrder || ord.orderId) + '</h3>' +
          '<small style="color:var(--text-muted);">Perbarui informasi pelanggan, jadwal deadline, atau rincian biaya</small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleUpdateOrder(event, \'' + ord.orderId + '\', \'' + (ord.tipeOrder || 'Online') + '\')">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Nama Pelanggan / Tim *</label>' +
              '<input type="text" id="editOrdPelanggan" class="input-control" style="width:100%;" value="' + (ord.namaPelanggan || '').replace(/"/g, '&quot;') + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Nomor WhatsApp</label>' +
              '<input type="text" id="editOrdWa" class="input-control" style="width:100%;" value="' + (ord.nomorWa || '') + '">' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">' + (isOnline ? 'Platform / Marketplace' : 'Sumber Pesanan') + '</label>' +
              '<input type="text" id="editOrdPlatform" class="input-control" style="width:100%;" value="' + (isOnline ? (ord.platform || 'Shopee') : (ord.sumberPesanan || 'Direct')) + '">' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">' + (isOnline ? 'No. Resi / Marketplace' : 'Deadline') + '</label>' +
              '<input type="text" id="editOrdMpOrDl" class="input-control" style="width:100%;" value="' + (isOnline ? (ord.nomorMarketplace || '') : (ord.deadline || '')) + '">' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Total PCS *</label>' +
              '<input type="number" id="editOrdPcs" class="input-control" style="width:100%;" min="1" value="' + (ord.totalPcs || 1) + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Total Tagihan (Rp) *</label>' +
              '<input type="number" id="editOrdTagihan" class="input-control" style="width:100%;" min="0" value="' + (ord.totalTagihan || 0) + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Deadline</label>' +
              '<input type="text" id="editOrdDeadline" class="input-control" style="width:100%;" value="' + (ord.deadline || '') + '">' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan Pesanan</label>' +
            '<textarea id="editOrdCatatan" class="input-control" style="width:100%;height:60px;">' + (ord.catatan && ord.catatan !== '-' ? ord.catatan : '') + '</textarea>' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveEditOrder">Simpan Perubahan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleUpdateOrder(e, orderId, tipeOrder) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveEditOrder');
  var isOnline = (tipeOrder === 'Online');
  var payload = {
    orderId: orderId,
    tipeOrder: tipeOrder,
    preserveItems: true,
    namaPelanggan: document.getElementById('editOrdPelanggan').value.trim(),
    nomorWa: document.getElementById('editOrdWa').value.trim() || '-',
    platform: isOnline ? document.getElementById('editOrdPlatform').value.trim() : 'Direct',
    sumberPesanan: isOnline ? 'Marketplace' : document.getElementById('editOrdPlatform').value.trim(),
    nomorMarketplace: isOnline ? document.getElementById('editOrdMpOrDl').value.trim() : '-',
    totalPcs: parseInt(document.getElementById('editOrdPcs').value, 10) || 1,
    hargaKotor: parseFloat(document.getElementById('editOrdTagihan').value) || 0,
    diskon: 0,
    biayaTambahan: 0,
    biayaAdminMarketplace: 0,
    deadline: document.getElementById('editOrdDeadline').value.trim() || '-',
    catatan: document.getElementById('editOrdCatatan').value.trim() || '-'
  };

  callBackend('apiSaveOrder', payload, btn).then(function(res) {
    showToast(res.message || 'Pesanan berhasil diperbarui!', 'success');
    closeModal();
    if (appState.currentTab === 'orderOnline') fetchOrdersTable('Online');
    else if (appState.currentTab === 'orderOffline') fetchOrdersTable('Offline');
    else if (appState.currentTab === 'orderMakloon') fetchOrdersTable('Makloon');
    else if (appState.currentTab === 'worksheet') refreshFloorKanban();
  });
}

function handleDeleteOrder(orderId, nomorOrder, fromModal) {
  if (!getStagePermissions().canSeeFinance) {
    showToast('Akses ditolak: Hanya Owner dan Admin yang boleh menghapus pesanan.', 'error');
    return;
  }
  var alasan = prompt('Yakin ingin membatalkan & menghapus pesanan ' + nomorOrder + '?\nMasukkan alasan penghapusan:');
  if (alasan === null) return;
  callBackend('apiSoftDeleteOrder', { orderId: orderId, alasan: alasan || 'Dihapus oleh Admin/Owner' }).then(function(res) {
    showToast(res.message || 'Pesanan berhasil dihapus.', 'success');
    if (fromModal) closeModal();
    if (appState.currentTab === 'orderOnline') fetchOrdersTable('Online');
    else if (appState.currentTab === 'orderOffline') fetchOrdersTable('Offline');
    else if (appState.currentTab === 'orderMakloon') fetchOrdersTable('Makloon');
    else if (appState.currentTab === 'worksheet') refreshFloorKanban();
  });
}

// 2. INVENTARIS: TAMBAH, EDIT & HAPUS
function openInventoryModal(barangId) {
  var it = barangId ? (window.cachedInventoryList || []).find(function(x) { return x.barangId === barangId; }) : null;
  var content =
    '<div class="modal-card" style="max-width:500px;">' +
      '<div class="modal-header">' +
        '<h3>' + (it ? 'Edit Barang / Kain: ' + it.namaBarang : 'Tambah Barang / Kain Baru') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveInventoryItem(event, \'' + (barangId || '') + '\')">' +
          '<div style="display:grid;grid-template-columns:1fr 2fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Kode Barang</label>' +
              '<input type="text" id="invKode" class="input-control" style="width:100%;" value="' + (it ? it.kodeBarang : '') + '" placeholder="Otomatis">' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Nama Barang / Kain *</label>' +
              '<input type="text" id="invNama" class="input-control" style="width:100%;" value="' + (it ? it.namaBarang : '') + '" required placeholder="Contoh: Dryfit Milano 160gsm">' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Kategori</label>' +
              '<select id="invKategori" class="select-control" style="width:100%;">' +
                '<option value="Kain"' + (it && it.kategori === 'Kain' ? ' selected' : '') + '>Kain</option>' +
                '<option value="Kertas Sublim"' + (it && it.kategori === 'Kertas Sublim' ? ' selected' : '') + '>Kertas Sublim</option>' +
                '<option value="Tinta"' + (it && it.kategori === 'Tinta' ? ' selected' : '') + '>Tinta</option>' +
                '<option value="Aksesoris"' + (it && it.kategori === 'Aksesoris' ? ' selected' : '') + '>Aksesoris</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Satuan *</label>' +
              '<select id="invSatuan" class="select-control" style="width:100%;">' +
                '<option value="Kg"' + (it && it.satuan === 'Kg' ? ' selected' : '') + '>Kg (Kilogram)</option>' +
                '<option value="Roll"' + (it && it.satuan === 'Roll' ? ' selected' : '') + '>Roll</option>' +
                '<option value="Liter"' + (it && it.satuan === 'Liter' ? ' selected' : '') + '>Liter</option>' +
                '<option value="Pcs"' + (it && it.satuan === 'Pcs' ? ' selected' : '') + '>Pcs</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Stok Fisik *</label>' +
              '<input type="number" id="invStok" class="input-control" style="width:100%;" step="0.1" min="0" value="' + (it ? it.stok : 0) + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Harga Beli / Satuan (Rp)</label>' +
              '<input type="number" id="invHarga" class="input-control" style="width:100%;" min="0" value="' + (it ? it.hargaBeli : 0) + '">' +
            '</div>' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveInv">Simpan Barang</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveInventoryItem(e, barangId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveInv');
  var payload = {
    barangId: barangId || undefined,
    kodeBarang: document.getElementById('invKode').value.trim(),
    namaBarang: document.getElementById('invNama').value.trim(),
    kategori: document.getElementById('invKategori').value,
    satuan: document.getElementById('invSatuan').value,
    stok: document.getElementById('invStok').value,
    hargaBeli: document.getElementById('invHarga').value
  };
  callBackend('apiSaveInventoryItem', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadInventoryView(document.getElementById('viewContainer'));
  });
}

function handleDeleteInventory(barangId, nama) {
  if (!confirm('Hapus barang "' + nama + '" dari daftar aktif inventaris?')) return;
  callBackend('apiDeleteInventoryItem', barangId).then(function(res) {
    showToast(res.message, 'success');
    loadInventoryView(document.getElementById('viewContainer'));
  });
}

// 3. PURCHASING PO: TAMBAH, EDIT & HAPUS
function openPurchasingModal() {
  var today = new Date().toISOString().split('T')[0];
  var content =
    '<div class="modal-card" style="max-width:520px;">' +
      '<div class="modal-header">' +
        '<h3>Buat Purchase Order (PO) Supplier Baru</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveNewPurchasing(event)">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Tanggal PO *</label>' +
              '<input type="date" id="poTgl" class="input-control" style="width:100%;" value="' + today + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Nama Supplier *</label>' +
              '<input type="text" id="poSupplier" class="input-control" style="width:100%;" required placeholder="Toko Kain / Tinta">' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">ID Barang (Opsional)</label>' +
              '<input type="text" id="poBrgId" class="input-control" style="width:100%;" value="BRG-001">' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Jumlah Beli *</label>' +
              '<input type="number" id="poQty" class="input-control" style="width:100%;" min="1" value="10" required>' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Harga Satuan (Rp) *</label>' +
              '<input type="number" id="poHarga" class="input-control" style="width:100%;" min="0" value="85000" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Metode Bayar</label>' +
              '<select id="poMetode" class="select-control" style="width:100%;">' +
                '<option value="Transfer Lunas">Transfer Lunas</option>' +
                '<option value="Cash">Cash</option>' +
                '<option value="Termin 30 Hari (Kertas/Tinta)">Termin 30 Hari</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan PO</label>' +
            '<input type="text" id="poCatatan" class="input-control" style="width:100%;" placeholder="Keterangan tambahan...">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSavePO">Buat PO</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveNewPurchasing(e) {
  e.preventDefault();
  var btn = document.getElementById('btnSavePO');
  var qty = parseFloat(document.getElementById('poQty').value) || 1;
  var hrg = parseFloat(document.getElementById('poHarga').value) || 0;
  var payload = {
    tanggalPO: document.getElementById('poTgl').value,
    supplierNama: document.getElementById('poSupplier').value.trim(),
    metodeBayar: document.getElementById('poMetode').value,
    catatan: document.getElementById('poCatatan').value.trim() || '-',
    items: [{ barangId: document.getElementById('poBrgId').value.trim(), jumlah: qty, harga: hrg, satuan: 'Kg' }]
  };
  callBackend('apiSavePurchasingPO', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadPurchasingView(document.getElementById('viewContainer'));
  });
}

function openEditPurchasingModal(poId) {
  var it = (window.cachedPurchasingList || []).find(function(x) { return x.poId === poId; });
  if (!it) return;
  var content =
    '<div class="modal-card" style="max-width:480px;">' +
      '<div class="modal-header">' +
        '<h3>Edit PO: ' + it.nomorPO + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleUpdatePurchasingPO(event, \'' + poId + '\')">' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Supplier *</label>' +
            '<input type="text" id="editPoSupp" class="input-control" style="width:100%;" value="' + (it.supplierId || '') + '" required>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Total Nilai PO (Rp) *</label>' +
              '<input type="number" id="editPoNilai" class="input-control" style="width:100%;" value="' + (it.totalNilai || 0) + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Status Bayar</label>' +
              '<select id="editPoStatusBayar" class="select-control" style="width:100%;">' +
                '<option value="Lunas"' + (it.statusBayar === 'Lunas' ? ' selected' : '') + '>Lunas</option>' +
                '<option value="Belum Lunas"' + (it.statusBayar === 'Belum Lunas' ? ' selected' : '') + '>Belum Lunas</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan</label>' +
            '<input type="text" id="editPoCatatan" class="input-control" style="width:100%;" value="' + (it.catatan || '') + '">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnUpdatePO">Simpan Perubahan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleUpdatePurchasingPO(e, poId) {
  e.preventDefault();
  var btn = document.getElementById('btnUpdatePO');
  var payload = {
    poId: poId,
    supplierNama: document.getElementById('editPoSupp').value.trim(),
    totalNilai: document.getElementById('editPoNilai').value,
    statusBayar: document.getElementById('editPoStatusBayar').value,
    catatan: document.getElementById('editPoCatatan').value.trim()
  };
  callBackend('apiUpdatePurchasingPO', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadPurchasingView(document.getElementById('viewContainer'));
  });
}

function handleDeletePurchasing(poId, nomorPO) {
  if (!confirm('Yakin ingin menghapus Purchase Order ' + nomorPO + '?')) return;
  callBackend('apiDeletePurchasingPO', poId).then(function(res) {
    showToast(res.message, 'success');
    loadPurchasingView(document.getElementById('viewContainer'));
  });
}

// 4. KEUANGAN / BUKU KAS: TAMBAH, EDIT & HAPUS
function openBiayaManualModal(biayaId) {
  var it = biayaId ? (window.cachedFinanceList || []).find(function(x) { return x.biayaId === biayaId; }) : null;
  var today = new Date().toISOString().split('T')[0];
  var content =
    '<div class="modal-card" style="max-width:480px;">' +
      '<div class="modal-header">' +
        '<h3>' + (it ? 'Edit Transaksi Kas: ' + it.noTransaksi : 'Catat Pemasukan / Pengeluaran Kas') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveBiaya(event, \'' + (biayaId || '') + '\')">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Tanggal</label>' +
              '<input type="date" id="finTgl" class="input-control" style="width:100%;" value="' + (it ? it.tanggal : today) + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Jenis Arus *</label>' +
              '<select id="finJenis" class="select-control" style="width:100%;">' +
                '<option value="Pengeluaran"' + (it && it.jenisArus === 'Pengeluaran' ? ' selected' : '') + '>Pengeluaran</option>' +
                '<option value="Pemasukan"' + (it && it.jenisArus === 'Pemasukan' ? ' selected' : '') + '>Pemasukan</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Kategori *</label>' +
              '<input type="text" id="finKategori" class="input-control" style="width:100%;" value="' + (it ? it.kategori : 'Operasional Kantor') + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Nominal (Rp) *</label>' +
              '<input type="number" id="finNominal" class="input-control" style="width:100%;" value="' + (it ? it.nominal : '') + '" min="0" required>' +
            '</div>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Masuk Buku Keuangan</label>' +
              '<select id="finBukuTag" class="select-control" style="width:100%;">' +
                '<option value="umum"' + (!it || !/\[Buku:\s*(Pajak|Non-Pajak)\]/i.test(it.keterangan || '') ? ' selected' : '') + '>Umum (Semua Buku)</option>' +
                '<option value="pajak"' + (it && /\[Buku:\s*Pajak\]/i.test(it.keterangan || '') ? ' selected' : '') + '>📘 Buku Pajak (Online)</option>' +
                '<option value="nonpajak"' + (it && /\[Buku:\s*Non-Pajak\]/i.test(it.keterangan || '') ? ' selected' : '') + '>📙 Buku Non-Pajak (Offline &amp; Makloon)</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Keterangan</label>' +
              '<input type="text" id="finKet" class="input-control" style="width:100%;" value="' + (it && it.keterangan ? String(it.keterangan).replace(/\[Buku:\s*[^\]]*\]\s*/gi, '').replace(/"/g, '&quot;') : '') + '" placeholder="Catatan transaksi kas...">' +
            '</div>' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveBiayaSubmit">Simpan Transaksi</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveBiaya(e, biayaId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveBiayaSubmit');
  var bukuTag = document.getElementById('finBukuTag') ? document.getElementById('finBukuTag').value : 'umum';
  var cleanKet = document.getElementById('finKet').value.replace(/\[Buku:\s*[^\]]*\]\s*/gi, '').trim();
  var bukuPrefix = bukuTag === 'pajak' ? '[Buku: Pajak]' : (bukuTag === 'nonpajak' ? '[Buku: Non-Pajak]' : '');
  var finalKet = [bukuPrefix, cleanKet].filter(Boolean).join(' ').trim() || '-';
  callBackend('apiRecordBiaya', {
    biayaId: biayaId || undefined,
    tanggal: document.getElementById('finTgl').value,
    jenisArus: document.getElementById('finJenis').value,
    kategori: document.getElementById('finKategori').value.trim(),
    nominal: parseFloat(document.getElementById('finNominal').value) || 0,
    keterangan: finalKet
  }, btn).then(function(res) {
    showToast(res.message || 'Transaksi berhasil disimpan!', 'success');
    closeModal();
    if (typeof loadFinanceView === 'function' && document.getElementById('viewContainer')) {
      loadFinanceView(document.getElementById('viewContainer'));
    }
  });
}

function openUserModal(userId) {
  var isOwner = appState.user && String(appState.user.role || '').toUpperCase() === 'OWNER';
  if (!isOwner) {
    showToast('Akses ditolak: Hanya Owner yang berhak menambah atau mengubah akun pengguna.', 'error');
    return;
  }
  var u = userId ? (window.cachedUsersList || []).find(function(x) { return x.userId === userId; }) : null;
  var isEdit = !!u;
  window._editingUserAvatarState = { base64Data: '', mimeType: '', reset: false, existingUrl: (u && u.avatarUrl) ? u.avatarUrl : '' };
  var roles = ['OWNER', 'ADMIN', 'ADMIN_ORDER', 'SUBLIM', 'CUTTING', 'QC', 'PACKING', 'FINANCE', 'HRD'];
  var roleOpts = roles.map(function(r) {
    var sel = (u && u.role === r) ? ' selected' : (!u && r === 'ADMIN' ? ' selected' : '');
    return '<option value="' + r + '"' + sel + '>' + r + '</option>';
  }).join('');
  var statusVal = (u && u.status) ? u.status : 'Aktif';
  var initChar = u ? String(u.namaLengkap || u.username || 'U').trim().charAt(0).toUpperCase() : 'U';
  var curAvatarHtml = (u && u.avatarUrl)
    ? '<img src="' + escExcelHtml_(u.avatarUrl) + '" style="width:62px;height:62px;border-radius:50%;object-fit:cover;border:2px solid #cbd5e1;display:block;">'
    : '<div style="width:62px;height:62px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:800;font-size:22px;display:flex;align-items:center;justify-content:center;">' + escExcelHtml_(initChar) + '</div>';

  openModal(
    '<div class="modal-header">' +
      '<h3>' + (isEdit ? '✏️ Edit Akun Petugas' : '➕ Tambah Petugas Baru') + '</h3>' +
      '<button type="button" class="btn-icon" onclick="closeModal()">✕</button>' +
    '</div>' +
    '<form onsubmit="handleSaveUser(event, \'' + (isEdit ? u.userId : '') + '\')">' +
      '<div class="modal-body">' +
        '<div style="display:flex;align-items:center;gap:14px;padding:12px;background:#f8fafc;border:1px solid var(--border-color);border-radius:10px;margin-bottom:14px;flex-wrap:wrap;">' +
          '<div id="modalUserAvatarPreview">' + curAvatarHtml + '</div>' +
          '<div style="flex:1;min-width:190px;">' +
            '<div style="font-size:12px;font-weight:800;color:#0f172a;margin-bottom:4px;">📷 Foto Profil Akun / Role</div>' +
            '<input type="file" id="usrAvatarFileInput" accept="image/*" class="input-control" style="width:100%;font-size:11.5px;padding:4px;" onchange="previewModalUserAvatar(event)">' +
            '<div style="display:flex;align-items:center;gap:8px;margin-top:6px;">' +
              '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;padding:2px 8px;" onclick="resetModalUserAvatar(\'' + escExcelHtml_(initChar) + '\')">🗑️ Hapus Foto</button>' +
              '<small style="color:var(--text-muted);font-size:10.5px;">PNG/JPG/WebP, maks 1 MB</small>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="form-group">' +
            '<label>Username *</label>' +
            '<input type="text" id="usrUsername" class="input-control" required value="' + (u ? String(u.username || '').replace(/"/g, '&quot;') : '') + '"' + (isEdit ? ' readonly style="background:#f1f5f9;"' : ' placeholder="Contoh: budi"') + '>' +
          '</div>' +
          '<div class="form-group">' +
            '<label>Nama Lengkap *</label>' +
            '<input type="text" id="usrNama" class="input-control" required value="' + (u ? String(u.namaLengkap || '').replace(/"/g, '&quot;') : '') + '" placeholder="Contoh: Budi Santoso">' +
          '</div>' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="form-group">' +
            '<label>No. HP / WhatsApp</label>' +
            '<input type="text" id="usrHp" class="input-control" value="' + (u && u.nomorHp && u.nomorHp !== '-' ? String(u.nomorHp).replace(/"/g, '&quot;') : '') + '" placeholder="0812...">' +
          '</div>' +
          '<div class="form-group">' +
            '<label>Departemen *</label>' +
            '<input type="text" id="usrDept" class="input-control" list="usrDeptList" required value="' + (u ? String(u.departemen || '').replace(/"/g, '&quot;') : '') + '" placeholder="Contoh: Printing Sublim">' +
            '<datalist id="usrDeptList">' +
              '<option value="Owner"><option value="Admin"><option value="Printing Sublim">' +
              '<option value="Cutting Bahan"><option value="QC"><option value="Pengiriman">' +
              '<option value="Finance"><option value="HRD">' +
            '</datalist>' +
          '</div>' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="form-group">' +
            '<label>Role Hak Akses *</label>' +
            '<select id="usrRole" class="input-control" required>' + roleOpts + '</select>' +
          '</div>' +
          '<div class="form-group">' +
            '<label>Status Akun</label>' +
            '<select id="usrStatus" class="input-control">' +
              '<option value="Aktif"' + (statusVal === 'Aktif' ? ' selected' : '') + '>Aktif</option>' +
              '<option value="Nonaktif"' + (statusVal === 'Nonaktif' ? ' selected' : '') + '>Nonaktif</option>' +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div class="form-group">' +
          '<label>' + (isEdit ? 'Password Login Baru (Opsional)' : 'Password Login') + '</label>' +
          '<input type="text" id="usrPassword" class="input-control" value="' + (isEdit && u.loginPassword ? String(u.loginPassword).replace(/"/g, '&quot;') : '') + '" placeholder="' + (isEdit ? 'Kosongkan jika tidak ingin mengganti password' : 'Kosongkan untuk password default') + '">' +
        '</div>' +
      '</div>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
        '<button type="submit" id="btnSaveUser" class="btn btn-primary">Simpan Akun</button>' +
      '</div>' +
    '</form>'
  );
}

function previewModalUserAvatar(event) {
  var file = event.target && event.target.files && event.target.files[0];
  if (!file) return;
  if (file.size > 1048576) {
    showToast('Ukuran foto terlalu besar (' + (file.size / 1048576).toFixed(2) + ' MB). Maksimal 1 MB!', 'error');
    event.target.value = '';
    return;
  }
  var reader = new FileReader();
  reader.onload = function(e) {
    window._editingUserAvatarState = {
      base64Data: e.target.result,
      mimeType: file.type || 'image/png',
      reset: false
    };
    var prev = document.getElementById('modalUserAvatarPreview');
    if (prev) {
      prev.innerHTML = '<img src="' + e.target.result + '" style="width:62px;height:62px;border-radius:50%;object-fit:cover;border:2px solid #4f46e5;display:block;">';
    }
  };
  reader.readAsDataURL(file);
}

function resetModalUserAvatar(initChar) {
  window._editingUserAvatarState = { base64Data: '', mimeType: '', reset: true };
  var inp = document.getElementById('usrAvatarFileInput');
  if (inp) inp.value = '';
  var prev = document.getElementById('modalUserAvatarPreview');
  if (prev) {
    prev.innerHTML = '<div style="width:62px;height:62px;border-radius:50%;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;font-weight:800;font-size:22px;display:flex;align-items:center;justify-content:center;">' + escExcelHtml_(initChar || 'U') + '</div>';
  }
}

function handleSaveUser(e, userId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveUser');
  var avState = window._editingUserAvatarState || {};
  var payload = {
    userId: userId || undefined,
    username: document.getElementById('usrUsername').value.trim(),
    namaLengkap: document.getElementById('usrNama').value.trim(),
    nomorHp: document.getElementById('usrHp').value.trim() || '-',
    departemen: document.getElementById('usrDept').value.trim(),
    role: document.getElementById('usrRole').value,
    status: document.getElementById('usrStatus').value || 'Aktif',
    password: document.getElementById('usrPassword').value.trim(),
    avatarBase64: avState.base64Data || '',
    avatarMimeType: avState.mimeType || '',
    resetAvatar: !!avState.reset
  };
  callBackend('apiSaveUser', payload, btn).then(function(res) {
    if (appState && appState.user && userId && appState.user.userId === userId && res && res.avatarUrl !== undefined) {
      appState.user.avatarUrl = res.avatarUrl || '';
      localStorage.setItem('artees_user', JSON.stringify(appState.user));
      applyUserSidebarAvatar_(appState.user.avatarUrl, appState.user.namaLengkap);
    }
    showToast(res.message || 'Data pengguna berhasil disimpan!', 'success');
    closeModal();
    loadSettingsView(document.getElementById('viewContainer'));
  });
}

function handleDeleteUser(userId, nama) {
  var safeNama = String(nama || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  openModal(
    '<div class="modal-header">' +
      '<h3>⚠️ Konfirmasi Hapus Akun</h3>' +
      '<button type="button" class="btn-icon" onclick="closeModal()">✕</button>' +
    '</div>' +
    '<div class="modal-body">' +
      '<p>Hapus akun pengguna <strong>' + safeNama + '</strong> secara permanen?</p>' +
    '</div>' +
    '<div class="modal-footer">' +
      '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
      '<button type="button" id="btnConfirmDelUser" class="btn btn-primary" style="background:#dc2626;" onclick="confirmDeleteUser(\'' + userId + '\')">Hapus Permanen</button>' +
    '</div>'
  );
}

function confirmDeleteUser(userId) {
  var btn = document.getElementById('btnConfirmDelUser');
  callBackend('apiDeleteUser', userId, btn).then(function(res) {
    showToast(res.message || 'Akun berhasil dihapus.', 'success');
    closeModal();
    loadSettingsView(document.getElementById('viewContainer'));
  });
}

// TOAST NOTIFICATION UTILITY
function showToast(message, type) {
  var container = document.getElementById('toastContainer');
  if (!container) return;

  var toast = document.createElement('div');
  toast.className = 'toast ' + (type || 'neutral');
  toast.innerHTML = 
    '<svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v5z"/></svg>' +
    '<span>' + message + '</span>';

  container.appendChild(toast);
  setTimeout(function() {
    toast.remove();
  }, 4000);
}

// MOBILE SIDEBAR TOGGLE + APK BOTTOM NAV SHELL
function ensureMobileApkShell_() {
  var host = document.body || document.documentElement;
  var shell = document.getElementById('appShell');
  if (!host || !shell || shell.style.display === 'none') return;
  if (!document.getElementById('mobileSidebarBackdrop')) {
    var bd = document.createElement('div');
    bd.id = 'mobileSidebarBackdrop';
    bd.className = 'mobile-sidebar-backdrop';
    bd.setAttribute('onclick', 'closeMobileSidebar()');
    host.appendChild(bd);
  }
  if (!document.getElementById('mobileBottomNav')) {
    var nav = document.createElement('nav');
    nav.id = 'mobileBottomNav';
    nav.className = 'mobile-bottom-nav';
    nav.setAttribute('aria-label', 'Navigasi Mobile');
    host.appendChild(nav);
  }
}

function destroyMobileApkShell_() {
  var bd = document.getElementById('mobileSidebarBackdrop');
  if (bd && bd.parentNode) bd.parentNode.removeChild(bd);
  var nav = document.getElementById('mobileBottomNav');
  if (nav && nav.parentNode) nav.parentNode.removeChild(nav);
}

function renderMobileBottomNav_(allowedTabs, activeTab) {
  ensureMobileApkShell_();
  var nav = document.getElementById('mobileBottomNav');
  if (!nav) return;

  var list = Array.isArray(allowedTabs) ? allowedTabs : [];
  var priorityOrder = ['dashboard', 'orderOnline', 'worksheet', 'suratJalan', 'cutting', 'finance', 'hrd', 'rejectReport', 'invoices', 'inventory'];
  var metaMap = {
    dashboard: { icon: '🏠', label: 'Beranda' },
    orderOnline: { icon: '🛒', label: 'Order' },
    orderOffline: { icon: '📋', label: 'Offline' },
    worksheet: { icon: '⚙️', label: 'Worksheet' },
    suratJalan: { icon: '🚚', label: 'Surat Jalan' },
    cutting: { icon: '✂️', label: 'Cutting' },
    finance: { icon: '💰', label: 'Keuangan' },
    hrd: { icon: '👥', label: 'HRD' },
    rejectReport: { icon: '⚠️', label: 'Reject' },
    invoices: { icon: '🧾', label: 'Invoice' },
    inventory: { icon: '📦', label: 'Stok' }
  };

  var picks = [];
  for (var i = 0; i < priorityOrder.length && picks.length < 4; i++) {
    var k = priorityOrder[i];
    if (list.indexOf(k) !== -1) picks.push(k);
  }
  if (picks.length < 4) {
    for (var j = 0; j < list.length && picks.length < 4; j++) {
      if (picks.indexOf(list[j]) === -1 && metaMap[list[j]]) picks.push(list[j]);
    }
  }

  var html = picks.map(function(tabId) {
    var m = metaMap[tabId] || { icon: '•', label: tabId };
    var isAct = (tabId === activeTab);
    return '<button type="button" class="mobile-bottom-nav-item' + (isAct ? ' active' : '') + '" data-bnav-tab="' + tabId + '" onclick="switchTab(\'' + tabId + '\')">' +
      '<span class="mobile-bottom-nav-icon">' + m.icon + '</span>' +
      '<span class="mobile-bottom-nav-label">' + m.label + '</span>' +
    '</button>';
  }).join('');

  html += '<button type="button" class="mobile-bottom-nav-item" id="mobileBottomMenuBtn" onclick="toggleMobileSidebar()">' +
    '<span class="mobile-bottom-nav-icon">☰</span>' +
    '<span class="mobile-bottom-nav-label">Menu</span>' +
  '</button>';

  nav.innerHTML = html;
}

function syncMobileBottomNavActive_(tabId) {
  var items = document.querySelectorAll('#mobileBottomNav .mobile-bottom-nav-item[data-bnav-tab]');
  for (var i = 0; i < items.length; i++) {
    if (items[i].getAttribute('data-bnav-tab') === tabId) items[i].classList.add('active');
    else items[i].classList.remove('active');
  }
}

function toggleMobileSidebar() {
  ensureMobileApkShell_();
  var sb = document.querySelector('.sidebar');
  var bd = document.getElementById('mobileSidebarBackdrop');
  if (sb) {
    var willOpen = !sb.classList.contains('open');
    sb.classList.toggle('open', willOpen);
    if (bd) bd.classList.toggle('open', willOpen);
  }
}

function closeMobileSidebar() {
  var sb = document.querySelector('.sidebar');
  var bd = document.getElementById('mobileSidebarBackdrop');
  if (sb) sb.classList.remove('open');
  if (bd) bd.classList.remove('open');
}

// ============================================================================
// SURAT JALAN KONVEKSI, MASTER MODEL DROPDOWN & INVOICE JAHIT MINGGUAN (SABTU)
// ============================================================================
window.suratJalanActiveTab = window.suratJalanActiveTab || 'list';

function loadSuratJalanView(container, silent) {
  if (!container) return Promise.resolve();
  var perms = getStagePermissions();
  var canSeeFinance = perms.canSeeFinance;
  var canCreateSJ = perms.canQc || perms.canSeeFinance;
  var isSilent = !!(silent && document.getElementById('suratJalanContentBox'));

  if (!isSilent) {
    container.innerHTML =
    '<div class="content-card" style="margin-bottom:16px;">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:10px;">' +
        '<div>' +
          '<h3 style="margin:0;">🚚 Surat Jalan Konveksi Makloon</h3>' +
          '<small style="color:var(--text-muted);">QC Terbitkan Surat Jalan (Multi-Batch Harian) • Packing Audit Barang Datang • Admin Rekap Invoice Sabtu</small>' +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          (canSeeFinance ? '<button class="btn btn-secondary btn-sm" onclick="openMasterModelModal()">⚙️ Master Model & Tarif</button>' : '') +
          (canCreateSJ ? '<button class="btn btn-primary btn-sm" onclick="openCreateSuratJalanModal()">+ Buat Surat Jalan Konveksi</button>' : '') +
        '</div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;padding:12px 20px;border-bottom:1px solid var(--border-color);background:#f8fafc;flex-wrap:wrap;">' +
        '<button class="btn ' + (window.suratJalanActiveTab === 'list' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="window.suratJalanActiveTab=\'list\';loadSuratJalanView(document.getElementById(\'viewContainer\'))">📋 Daftar Surat Jalan (QC & Packing)</button>' +
        (canSeeFinance ? '<button class="btn ' + (window.suratJalanActiveTab === 'invoice' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="window.suratJalanActiveTab=\'invoice\';loadSuratJalanView(document.getElementById(\'viewContainer\'))">💰 Rekap & Invoice Jahit Mingguan (Sabtu)</button>' : '') +
      '</div>' +
      '<div id="suratJalanContentBox" style="padding:16px;">' +
        '<p style="color:var(--text-muted);text-align:center;padding:24px;"><span class="spinner"></span> Memuat data Surat Jalan Konveksi...</p>' +
      '</div>' +
    '</div>';
  }

  return callBackend('apiGetSuratJalanData').then(function(res) {
    if (!res) return;
    var openSJNos = [];
    if (isSilent && window.suratJalanActiveTab !== 'invoice' && window.cachedSJData && Array.isArray(window.cachedSJData.batches)) {
      window.cachedSJData.batches.forEach(function(b, idx) {
        var el = document.getElementById('sjDetailBody_' + idx);
        if (el && el.style.display !== 'none' && b && b.noSuratJalan) {
          openSJNos.push(String(b.noSuratJalan));
        }
      });
    }
    window.cachedSJData = res;
    window.cachedMasterModels = res.masterModels || [];
    if (window.suratJalanActiveTab === 'invoice' && canSeeFinance) {
      renderRekapInvoiceSabtuTab();
    } else {
      renderSuratJalanListTab();
      if (openSJNos.length > 0 && Array.isArray(res.batches)) {
        res.batches.forEach(function(b, idx) {
          if (b && openSJNos.indexOf(String(b.noSuratJalan)) !== -1) {
            toggleSJDetailRow(idx);
          }
        });
      }
    }
  });
}

window.sjFilter = window.sjFilter || { date: 'all', customDate: '', search: '', status: 'all', konveksi: 'all', sesi: 'all', page: 1, pageSize: 25 };

function resolveSjSesiKey_(sj) {
  if (!sj) return 'REGULER';
  var s = String(sj.sesiKirim || '').trim().toUpperCase();
  if (s === 'KLOTER 1' || s === 'KLOTER 2' || s === 'KLOTER 3' || s === 'KLOTER 4' || s === 'KLOTER 5' || s === 'SORE' || s === 'URGENT') {
    return s;
  }
  return sj.isTambahanSore ? 'SORE' : 'REGULER';
}

function getSjSesiLabel_(sesiKey) {
  if (sesiKey === 'SORE') return 'TAMBAHAN SORE';
  if (sesiKey === 'URGENT') return 'URGENT';
  if (/^KLOTER [1-5]$/.test(sesiKey)) return sesiKey;
  return '';
}

function getSjSesiBadgeHtml_(sesiKey) {
  if (sesiKey === 'SORE') {
    return '<span style="background:#fef3c7;color:#b45309;border:1px solid #fcd34d;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;">🌇 TAMBAHAN SORE</span>';
  }
  if (sesiKey === 'URGENT') {
    return '<span style="background:#fee2e2;color:#b91c1c;border:1px solid #fca5a5;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;">🔥 URGENT</span>';
  }
  if (/^KLOTER [1-5]$/.test(sesiKey)) {
    return '<span style="background:#eef2ff;color:#4338ca;border:1px solid #c7d2fe;padding:2px 8px;border-radius:999px;font-size:10.5px;font-weight:800;">📦 ' + sesiKey + '</span>';
  }
  return '';
}

function buildSjSesiOptionsHtml_(selectedVal, includeLegacyReguler) {
  var opts = [
    { val: 'KLOTER 1', label: '📦 Kloter 1' },
    { val: 'KLOTER 2', label: '📦 Kloter 2' },
    { val: 'KLOTER 3', label: '📦 Kloter 3' },
    { val: 'KLOTER 4', label: '📦 Kloter 4' },
    { val: 'KLOTER 5', label: '📦 Kloter 5' },
    { val: 'SORE', label: '🌇 Tambahan Sore' },
    { val: 'URGENT', label: '🔥 Urgent' }
  ];
  if (includeLegacyReguler) {
    opts.unshift({ val: 'REGULER', label: 'Reguler (Data Lama)' });
  }
  var sel = selectedVal || 'KLOTER 1';
  return opts.map(function(o) {
    return '<option value="' + o.val + '"' + (sel === o.val ? ' selected' : '') + '>' + o.label + '</option>';
  }).join('');
}

function renderSuratJalanListTab() {
  var box = document.getElementById('suratJalanContentBox');
  if (!box || !window.cachedSJData) return;

  var perms = getStagePermissions();
  var list = window.cachedSJData.suratJalanList || [];
  var readyOrders = window.cachedSJData.readyOrders || [];
  var readyCount = readyOrders.length;
  var readyPcs = readyOrders.reduce(function(acc, r) { return acc + (Number(r.sisaSiapKirim) || 0); }, 0);
  var df = window.sjFilter || { date: 'all', customDate: '', search: '', status: 'all', konveksi: 'all', sesi: 'all' };
  if (!df.status) df.status = 'all';
  if (!df.konveksi) df.konveksi = 'all';
  if (!df.sesi) df.sesi = 'all';

  var totalSisaDiKonveksi = 0;
  var activeKloterCount = 0;
  var urgentKloterCount = 0;
  var totalSudahKembali = 0;
  var lengkapCount = 0;
  var konveksiSet = {};

  for (var idxK = 0; idxK < list.length; idxK++) {
    var sjItem = list[idxK];
    var sisa = Math.max(0, (Number(sjItem.totalKirim) || 0) - (Number(sjItem.totalKembali) || 0));
    totalSudahKembali += (Number(sjItem.totalKembali) || 0);
    if (sjItem.statusPenerimaan === 'LENGKAP') {
      lengkapCount++;
    } else {
      activeKloterCount++;
      totalSisaDiKonveksi += sisa;
      if (sjItem.hasUrgent) urgentKloterCount++;
    }
    var knvName = String(sjItem.namaKonveksi || '').trim();
    if (knvName) konveksiSet[knvName] = true;
  }
  var konveksiNames = Object.keys(konveksiSet).sort();

  var html =
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:14px;">' +
      '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px 14px;">' +
        '<div style="font-size:11px;font-weight:700;color:#1d4ed8;">📦 SIAP KIRIM KONVEKSI</div>' +
        '<div style="font-size:18px;font-weight:800;color:#1e3a8a;margin-top:2px;">' + readyCount + ' Order <span style="font-size:12px;font-weight:700;">(' + readyPcs + ' PCS)</span></div>' +
      '</div>' +
      '<div style="background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;padding:10px 14px;">' +
        '<div style="font-size:11px;font-weight:700;color:#c2410c;">🧵 SEDANG DI KONVEKSI</div>' +
        '<div style="font-size:18px;font-weight:800;color:#9a3412;margin-top:2px;">' + totalSisaDiKonveksi + ' PCS <span style="font-size:12px;font-weight:700;">(' + activeKloterCount + ' Kloter)</span></div>' +
      '</div>' +
      '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:10px 14px;">' +
        '<div style="font-size:11px;font-weight:700;color:#dc2626;">🔥 KLOTER URGENT AKTIF</div>' +
        '<div style="font-size:18px;font-weight:800;color:#991b1b;margin-top:2px;">' + urgentKloterCount + ' Kloter</div>' +
      '</div>' +
      '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:10px 14px;">' +
        '<div style="font-size:11px;font-weight:700;color:#15803d;">✅ SUDAH DITERIMA PACKING</div>' +
        '<div style="font-size:18px;font-weight:800;color:#166534;margin-top:2px;">' + totalSudahKembali + ' PCS <span style="font-size:12px;font-weight:700;">(' + lengkapCount + ' Lengkap)</span></div>' +
      '</div>' +
    '</div>' +
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">' +
      '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
        '<span style="font-size:11px;font-weight:700;color:var(--text-muted);">STATUS:</span>' +
        '<button class="floor-filter-pill ' + (df.status === 'all' ? 'active' : '') + '" id="btnSjStat_all" onclick="setSJStatusFilter(\'all\')">Semua</button>' +
        '<button class="floor-filter-pill ' + (df.status === 'DI KONVEKSI' ? 'active' : '') + '" id="btnSjStat_DI KONVEKSI" onclick="setSJStatusFilter(\'DI KONVEKSI\')">Di Konveksi</button>' +
        '<button class="floor-filter-pill ' + (df.status === 'PARSIAL' ? 'active' : '') + '" id="btnSjStat_PARSIAL" onclick="setSJStatusFilter(\'PARSIAL\')">Parsial</button>' +
        '<button class="floor-filter-pill ' + (df.status === 'LENGKAP' ? 'active' : '') + '" id="btnSjStat_LENGKAP" onclick="setSJStatusFilter(\'LENGKAP\')">Lengkap</button>' +
        '<select id="sjKonveksiFilter" class="select-control" style="font-size:11px;padding:4px 8px;height:28px;min-width:140px;" onchange="setSJKonveksiFilter(this.value)">' +
          '<option value="all"' + (df.konveksi === 'all' ? ' selected' : '') + '>Semua Konveksi</option>' +
          konveksiNames.map(function(kn) {
            return '<option value="' + kn.toLowerCase() + '"' + (df.konveksi === kn.toLowerCase() ? ' selected' : '') + '>' + kn + '</option>';
          }).join('') +
        '</select>' +
        '<select id="sjSesiFilter" class="select-control" style="font-size:11px;padding:4px 8px;height:28px;min-width:155px;" onchange="setSJSesiFilter(this.value)">' +
          '<option value="all"' + (df.sesi === 'all' ? ' selected' : '') + '>Semua Sesi Kirim</option>' +
          '<option value="KLOTER 1"' + (df.sesi === 'KLOTER 1' ? ' selected' : '') + '>📦 Kloter 1</option>' +
          '<option value="KLOTER 2"' + (df.sesi === 'KLOTER 2' ? ' selected' : '') + '>📦 Kloter 2</option>' +
          '<option value="KLOTER 3"' + (df.sesi === 'KLOTER 3' ? ' selected' : '') + '>📦 Kloter 3</option>' +
          '<option value="KLOTER 4"' + (df.sesi === 'KLOTER 4' ? ' selected' : '') + '>📦 Kloter 4</option>' +
          '<option value="KLOTER 5"' + (df.sesi === 'KLOTER 5' ? ' selected' : '') + '>📦 Kloter 5</option>' +
          '<option value="SORE"' + (df.sesi === 'SORE' ? ' selected' : '') + '>🌇 Tambahan Sore</option>' +
          '<option value="URGENT"' + (df.sesi === 'URGENT' ? ' selected' : '') + '>🔥 Urgent</option>' +
          '<option value="REGULER"' + (df.sesi === 'REGULER' ? ' selected' : '') + '>Reguler (Data Lama)</option>' +
        '</select>' +
      '</div>' +
      '<input type="text" id="sjSearchInput" class="input-control" style="max-width:260px;font-size:12px;padding:6px 10px;" value="' + (df.search || '') + '" placeholder="🔍 Cari No. SJ / Konveksi / Order..." oninput="handleSJSearch(this.value)">' +
    '</div>' +
    '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:14px;padding:8px 12px;background:#f8fafc;border-radius:10px;border:1px solid var(--border-color);">' +
      '<span style="font-size:11px;font-weight:700;color:var(--text-muted);">📅 TANGGAL SJ:</span>' +
      '<button class="floor-filter-pill ' + (df.date === 'all' ? 'active' : '') + '" id="btnSjDate_all" onclick="setSJDateFilter(\'all\')">Semua</button>' +
      '<button class="floor-filter-pill ' + (df.date === 'today' ? 'active' : '') + '" id="btnSjDate_today" onclick="setSJDateFilter(\'today\')">Hari Ini</button>' +
      '<button class="floor-filter-pill ' + (df.date === 'yesterday' ? 'active' : '') + '" id="btnSjDate_yesterday" onclick="setSJDateFilter(\'yesterday\')">Kemarin</button>' +
      '<button class="floor-filter-pill ' + (df.date === '7days' ? 'active' : '') + '" id="btnSjDate_7days" onclick="setSJDateFilter(\'7days\')">7 Hari</button>' +
      '<input type="date" id="sjDateCustom" class="input-control" style="width:130px;padding:2px 8px;font-size:11px;height:28px;" value="' + (df.customDate || '') + '" onchange="handleSJCustomDate(this.value)" title="Pilih Tanggal Manual">' +
      '<span id="sjCounterText" style="margin-left:auto;font-size:11px;font-weight:700;color:var(--text-main);"></span>' +
    '</div>';

  if (list.length === 0) {
    html += '<p style="text-align:center;color:var(--text-muted);padding:32px;">Belum ada Surat Jalan Konveksi yang diterbitkan.</p>';
    box.innerHTML = html;
    return;
  }

  if (perms.canPacking || perms.canSeeFinance) {
    html +=
      '<div id="sjListBulkBar" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;padding:9px 14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '<label style="display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;cursor:pointer;margin:0;color:#166534;">' +
            '<input type="checkbox" id="sjListChkAll" onchange="toggleAllSJListCards(this.checked)" style="width:17px;height:17px;cursor:pointer;">' +
            '<span>Centang Semua SJ Belum Lengkap (Halaman Ini)</span>' +
          '</label>' +
          '<span id="sjListSelCount" style="font-size:11.5px;font-weight:700;color:#15803d;background:#dcfce7;padding:2px 9px;border-radius:999px;">0 SJ dipilih</span>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" id="btnBulkTerimaSJ" disabled onclick="handleBulkTerimaSuratJalan(this)">✅ Terima Lengkap Massal</button>' +
      '</div>';
  }

  var todayMid = new Date();
  todayMid.setHours(0, 0, 0, 0);

  html += '<div id="sjCardsList" style="display:grid;grid-template-columns:1fr;gap:8px;">';
  for (var i = 0; i < list.length; i++) {
    var sj = list[i];
    var statusCls = sj.statusPenerimaan === 'LENGKAP' ? 'success' : (sj.statusPenerimaan === 'PARSIAL' ? 'warning' : 'sublim');
    var statusLabel = sj.statusPenerimaan === 'LENGKAP' ? 'LENGKAP (' + sj.totalKembali + '/' + sj.totalKirim + ' PCS)' :
                      (sj.statusPenerimaan === 'PARSIAL' ? 'PARSIAL (' + sj.totalKembali + '/' + sj.totalKirim + ' PCS • Sisa ' + Math.max(0, sj.totalKirim - sj.totalKembali) + ')' : 'DI KONVEKSI (' + sj.totalKirim + ' PCS)');
    var sjYMD = parseDateYMD(sj.tanggal || '');
    var tipeTag = (sj.tipeSuratJalan === 'Offline') ? 'OFFLINE' : 'ONLINE';
    var tipeBadgeStyle = (tipeTag === 'OFFLINE')
      ? 'background:#ede9fe;color:#6d28d9;'
      : 'background:#dbeafe;color:#1d4ed8;';

    var ageBadgeHtml = '';
    if (sj.statusPenerimaan !== 'LENGKAP' && sjYMD) {
      var dtParts = sjYMD.split('-');
      if (dtParts.length === 3) {
        var sjDt = new Date(Number(dtParts[0]), Number(dtParts[1]) - 1, Number(dtParts[2]));
        var diffDays = Math.max(0, Math.floor((todayMid.getTime() - sjDt.getTime()) / 86400000));
        var ageStyle = diffDays >= 3
          ? 'background:#fee2e2;color:#dc2626;'
          : (diffDays >= 1 ? 'background:#fef3c7;color:#b45309;' : 'background:#f1f5f9;color:#475569;');
        var ageLabel = diffDays === 0 ? '⏱ Hari Ini' : ('⏱ ' + diffDays + ' Hari');
        ageBadgeHtml = '<span style="' + ageStyle + 'padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:700;">' + ageLabel + '</span>';
      }
    }

    var retInfoHtml = '';
    if (sj.totalKembali > 0 && sj.lastReturnInfo && sj.lastReturnInfo.petugas) {
      retInfoHtml = ' • Diterima: <strong style="color:#15803d;">' + sj.lastReturnInfo.petugas + '</strong> (' + sj.lastReturnInfo.tanggal + (sj.lastReturnInfo.jam ? ' ' + sj.lastReturnInfo.jam : '') + ')';
    }

    var sesiKey = resolveSjSesiKey_(sj);
    var sesiBadgeHtml = getSjSesiBadgeHtml_(sesiKey);
    var sesiSearchText = getSjSesiLabel_(sesiKey).toLowerCase();

    var canBulkAcceptCard = (perms.canPacking || perms.canSeeFinance) && sj.statusPenerimaan !== 'LENGKAP';
    var sjSisaPcs = Math.max(0, (Number(sj.totalKirim) || 0) - (Number(sj.totalKembali) || 0));

    html +=
      '<div class="sj-row-card" data-sj="' + escExcelHtml_(sj.noSuratJalan) + '" data-date="' + sjYMD + '" data-status="' + sj.statusPenerimaan + '" data-konveksi="' + String(sj.namaKonveksi || '').trim().toLowerCase() + '" data-sesi="' + sesiKey + '" data-search="' + (sj.noSuratJalan + ' ' + sj.namaKonveksi + ' ' + tipeTag + (sesiSearchText ? ' ' + sesiSearchText : '') + ' ' + sj.lines.map(function(l) { return l.nomorOrder + ' ' + l.namaPelanggan + ' ' + l.namaModel; }).join(' ')).toLowerCase() + '" style="border:1px solid var(--border-color);border-radius:10px;padding:10px 14px;background:#fff;box-shadow:var(--shadow-sm);">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">' +
          (canBulkAcceptCard ?
            '<input type="checkbox" class="sj-list-chk" data-sj="' + escExcelHtml_(sj.noSuratJalan) + '" data-pcs="' + sjSisaPcs + '" onchange="syncSJListSelectAllState()" style="width:18px;height:18px;cursor:pointer;margin:0;flex-shrink:0;" title="Pilih Surat Jalan untuk Terima Lengkap Massal">' : ''
          ) +
          '<div style="display:flex;flex-direction:column;gap:5px;flex:1;min-width:240px;">' +
            '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
              '<strong style="font-size:13.5px;color:var(--primary);">' + sj.noSuratJalan + '</strong>' +
              '<span style="' + tipeBadgeStyle + 'padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800;">' + tipeTag + '</span>' +
              sesiBadgeHtml +
              (sj.hasUrgent && sj.statusPenerimaan !== 'LENGKAP' && sesiKey !== 'URGENT' ? '<span style="background:#fee2e2;color:#dc2626;padding:2px 7px;border-radius:999px;font-size:10.5px;font-weight:800;">🔥 URGENT</span>' : '') +
              '<span class="status-pill ' + statusCls + '">' + statusLabel + '</span>' +
              ageBadgeHtml +
              (perms.canSeeFinance ? '<span class="status-pill ' + (sj.isLunas ? 'success' : 'neutral') + '">' + (sj.isLunas ? 'LUNAS' : 'BELUM BAYAR') + '</span>' : '') +
            '</div>' +
            '<div style="font-size:12px;color:var(--text-muted);line-height:1.4;">Konveksi: <strong style="color:var(--text-main);">' + sj.namaKonveksi + '</strong> • ' + sj.tanggal + ' (' + sj.jam + ')' + retInfoHtml + '</div>' +
          '</div>' +
          '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
            '<button class="btn btn-secondary btn-sm" id="btnSjToggle_' + i + '" onclick="toggleSJDetailRow(' + i + ')">👁️ Rincian (' + sj.lines.length + ')</button>' +
            '<button class="btn btn-secondary btn-sm" onclick="printSuratJalan(\'' + sj.noSuratJalan + '\')">🖨️ Cetak</button>' +
            '<button class="btn btn-secondary btn-sm" style="color:#0f766e;border-color:#99f6e4;background:#f0fdfa;" onclick="downloadSuratJalanImagesPDF(this, \'' + sj.noSuratJalan + '\')">🖼️ PDF Gambar</button>' +
            ((perms.canPacking || perms.canSeeFinance) && sj.statusPenerimaan !== 'LENGKAP' ?
              '<button class="btn btn-primary btn-sm" onclick="openTerimaSuratJalanModal(\'' + sj.noSuratJalan + '\')">✅ Terima</button>' : ''
            ) +
            ((!sj.isLunas && (perms.canSeeFinance || (perms.canQc && sj.statusPenerimaan === 'DI KONVEKSI'))) ?
              '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openEditSuratJalanModal(\'' + sj.noSuratJalan + '\')">✏️ Edit</button>' +
              '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteSuratJalan(\'' + sj.noSuratJalan + '\')">🗑️ Hapus</button>' : ''
            ) +
          '</div>' +
        '</div>' +
        '<div id="sjDetailBody_' + i + '" style="display:none;margin-top:10px;padding-top:10px;border-top:1px dashed #cbd5e1;">' +
          '<div style="font-size:11px;color:var(--text-muted);margin-bottom:6px;">QC/Pengirim: <strong>' + sj.petugas + '</strong> • Tipe: <strong>Order ' + (sj.tipeSuratJalan || 'Online') + '</strong> • Catatan: ' + (sj.catatan || '-') + '</div>' +
          '<div class="table-responsive">' +
            '<table class="data-table" style="font-size:12px;">' +
              '<thead><tr><th>No. Order</th><th>Pelanggan</th><th>Model &amp; Spesifikasi</th><th>Kirim</th><th>Sudah Datang</th><th>Sisa</th><th>Status</th></tr></thead>' +
              '<tbody>' +
                sj.lines.map(function(ln) {
                  var lnStatHtml = ln.sisaBelum <= 0
                    ? '<span class="status-pill success">✅ Lengkap</span>'
                    : (ln.jmlKembali > 0
                        ? '<span class="status-pill warning">⏳ Parsial</span>'
                        : '<span class="status-pill sublim">🧵 Di Konveksi</span>');
                  var specText = [ln.material || '-', ln.lengan || '-', 'Size ' + (ln.ukuran || '-'), ln.warnaAuto && ln.warnaAuto !== '-' ? ln.warnaAuto : ''].filter(Boolean).join(' • ');
                  return '<tr>' +
                    '<td class="cell-highlight">' + ln.nomorOrder + '<div style="margin-top:2px;"><span class="status-pill ' + (ln.tipeOrder === 'Offline' ? 'sublim' : 'neutral') + '" style="font-size:9.5px;">' + ln.tipeOrder + '</span></div></td>' +
                    '<td>' + ln.namaPelanggan + '</td>' +
                    '<td><strong>' + ln.namaModel + '</strong><div style="font-size:10.5px;color:var(--text-muted);">' + specText + '</div></td>' +
                    '<td><strong>' + ln.jmlKirim + ' PCS</strong></td>' +
                    '<td style="color:#16a34a;font-weight:700;">' + ln.jmlKembali + ' PCS</td>' +
                    '<td style="color:' + (ln.sisaBelum > 0 ? '#dc2626' : '#16a34a') + ';font-weight:700;">' + ln.sisaBelum + ' PCS</td>' +
                    '<td>' + lnStatHtml + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
          (function() {
            var batches = Array.isArray(sj.returnBatches) ? sj.returnBatches : [];
            if (batches.length === 0) {
              return '<div style="margin-top:10px;padding:8px 10px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;font-size:11px;color:var(--text-muted);">📥 Belum ada riwayat penerimaan barang untuk Surat Jalan ini.</div>';
            }
            return '<div style="margin-top:10px;padding:10px 12px;border-radius:8px;background:#f8fafc;border:1px solid #e2e8f0;">' +
              '<div style="font-size:11.5px;font-weight:800;color:var(--text-main);margin-bottom:6px;">📥 Timeline Riwayat Kedatangan (' + batches.length + ' Gelombang)</div>' +
              batches.map(function(bt, bIdx) {
                var itemTags = (bt.items || []).map(function(it) {
                  return '<span style="display:inline-block;background:#fff;border:1px solid #cbd5e1;border-radius:6px;padding:2px 7px;font-size:10.5px;">' +
                    '<strong>' + it.nomorOrder + '</strong> • ' + it.namaModel + ' (' + (it.ukuran || '-') + ') <strong>×' + it.jmlKembali + '</strong>' +
                  '</span>';
                }).join(' ');
                return '<div style="padding:8px 10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:6px;">' +
                  '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:5px;">' +
                    '<div style="font-size:11.5px;">' +
                      '<strong style="color:var(--primary);">Gelombang #' + (bIdx + 1) + '</strong> • ' +
                      '<strong>' + bt.tanggal + (bt.jam ? ' ' + bt.jam : '') + '</strong> • ' +
                      'Diterima: <strong style="color:#15803d;">' + bt.penerima + '</strong> • ' +
                      '<span style="background:#dcfce7;color:#15803d;padding:1px 7px;border-radius:999px;font-weight:800;font-size:10.5px;">+' + bt.totalPcs + ' PCS</span>' +
                    '</div>' +
                    ((perms.canSeeFinance && !sj.isLunas)
                      ? '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;font-size:10.5px;padding:2px 8px;" onclick="deleteSJReturnBatch(this, ' + i + ', ' + bIdx + ')">🗑️ Batalkan Gelombang</button>'
                      : '') +
                  '</div>' +
                  '<div style="display:flex;flex-wrap:wrap;gap:4px;">' + itemTags + '</div>' +
                  (bt.catatan && bt.catatan !== '-' ? '<div style="font-size:10.5px;color:var(--text-muted);margin-top:4px;">Catatan: ' + bt.catatan + '</div>' : '') +
                '</div>';
              }).join('') +
            '</div>';
          })() +
        '</div>' +
      '</div>';
  }
  html += '</div><div id="sjPaginationBar"></div>';
  box.innerHTML = html;
  applySJFilters();
}

function toggleSJDetailRow(idx) {
  var body = document.getElementById('sjDetailBody_' + idx);
  var btn = document.getElementById('btnSjToggle_' + idx);
  if (!body) return;
  var isHidden = (body.style.display === 'none');
  body.style.display = isHidden ? 'block' : 'none';
  if (btn) {
    btn.style.background = isHidden ? '#ede9fe' : '';
    btn.style.color = isHidden ? '#6d28d9' : '';
  }
}

function setSJDateFilter(mode) {
  window.sjFilter.date = mode;
  window.sjFilter.customDate = '';
  window.sjFilter.page = 1;
  var cEl = document.getElementById('sjDateCustom');
  if (cEl) cEl.value = '';
  ['all', 'today', 'yesterday', '7days'].forEach(function(m) {
    var b = document.getElementById('btnSjDate_' + m);
    if (b) {
      if (m === mode) b.classList.add('active');
      else b.classList.remove('active');
    }
  });
  applySJFilters();
}

function handleSJCustomDate(val) {
  if (val) {
    window.sjFilter.date = 'custom';
    window.sjFilter.customDate = val;
    window.sjFilter.page = 1;
    ['all', 'today', 'yesterday', '7days'].forEach(function(m) {
      var b = document.getElementById('btnSjDate_' + m);
      if (b) b.classList.remove('active');
    });
  } else {
    setSJDateFilter('all');
    return;
  }
  applySJFilters();
}

function setSJStatusFilter(statusVal) {
  window.sjFilter.status = statusVal || 'all';
  window.sjFilter.page = 1;
  ['all', 'DI KONVEKSI', 'PARSIAL', 'LENGKAP'].forEach(function(st) {
    var b = document.getElementById('btnSjStat_' + st);
    if (b) {
      if (st === window.sjFilter.status) b.classList.add('active');
      else b.classList.remove('active');
    }
  });
  applySJFilters();
}

function setSJKonveksiFilter(konvVal) {
  window.sjFilter.konveksi = konvVal || 'all';
  window.sjFilter.page = 1;
  applySJFilters();
}

function setSJSesiFilter(sesiVal) {
  window.sjFilter.sesi = sesiVal || 'all';
  window.sjFilter.page = 1;
  applySJFilters();
}

function handleSJSearch(q) {
  window.sjFilter.search = (q || '').toLowerCase().trim();
  window.sjFilter.page = 1;
  applySJFilters();
}

function applySJFilters() {
  var df = window.sjFilter || { date: 'all', customDate: '', search: '', status: 'all', konveksi: 'all', sesi: 'all', page: 1, pageSize: 25 };
  var cards = document.querySelectorAll('.sj-row-card');
  var todayStr = getYMDOffset(0);
  var yestStr = getYMDOffset(-1);
  var sevenDaysStr = getYMDOffset(-7);
  var matchedCards = [];

  cards.forEach(function(c) {
    var dStr = c.dataset.date || '';
    var sStr = c.dataset.search || '';
    var stStr = c.dataset.status || '';
    var knvStr = c.dataset.konveksi || '';
    var sesiStr = c.dataset.sesi || 'REGULER';
    var matchDate = true;
    if (df.date === 'today') matchDate = (dStr === todayStr);
    else if (df.date === 'yesterday') matchDate = (dStr === yestStr);
    else if (df.date === '7days') matchDate = (dStr >= sevenDaysStr && dStr <= todayStr);
    else if (df.date === 'custom' && df.customDate) matchDate = (dStr === df.customDate);

    var matchStatus = (!df.status || df.status === 'all' || stStr === df.status);
    var matchKonveksi = (!df.konveksi || df.konveksi === 'all' || knvStr === df.konveksi);
    var matchSesi = (!df.sesi || df.sesi === 'all' || sesiStr === df.sesi);
    var matchSearch = (!df.search || sStr.indexOf(df.search) !== -1);
    c.style.display = 'none';
    if (matchDate && matchStatus && matchKonveksi && matchSesi && matchSearch) {
      matchedCards.push(c);
    }
  });

  var sjSlice = getClientPageSlice(matchedCards, df);
  window.sjFilter = df;
  sjSlice.pageItems.forEach(function(c) {
    c.style.display = 'block';
  });

  var cTxt = document.getElementById('sjCounterText');
  if (cTxt) cTxt.innerText = 'Menampilkan ' + matchedCards.length + ' dari ' + cards.length + ' Surat Jalan';

  var pagBar = document.getElementById('sjPaginationBar');
  if (pagBar) {
    pagBar.innerHTML = buildArteesPaginationHtml({
      key: 'sjList',
      page: sjSlice.page,
      pageSize: sjSlice.pageSize,
      totalItems: sjSlice.totalItems,
      totalPages: sjSlice.totalPages,
      onChange: function(p, sz) {
        if (!window.sjFilter) window.sjFilter = {};
        window.sjFilter.page = p;
        window.sjFilter.pageSize = sz;
        applySJFilters();
      }
    });
  }
  syncSJListSelectAllState();
}

function getVisibleSJListCheckboxes_() {
  var out = [];
  var chks = document.querySelectorAll('.sj-list-chk');
  for (var i = 0; i < chks.length; i++) {
    var card = chks[i].closest ? chks[i].closest('.sj-row-card') : null;
    if (!card || card.style.display !== 'none') out.push(chks[i]);
  }
  return out;
}

function toggleAllSJListCards(checked) {
  var vis = getVisibleSJListCheckboxes_();
  for (var i = 0; i < vis.length; i++) {
    vis[i].checked = !!checked;
  }
  syncSJListSelectAllState();
}

function syncSJListSelectAllState() {
  var vis = getVisibleSJListCheckboxes_();
  var allChks = document.querySelectorAll('.sj-list-chk');
  var selCount = 0;
  var selPcs = 0;
  for (var i = 0; i < allChks.length; i++) {
    if (allChks[i].checked) {
      selCount++;
      selPcs += (parseInt(allChks[i].getAttribute('data-pcs'), 10) || 0);
    }
  }
  var visChecked = 0;
  for (var v = 0; v < vis.length; v++) {
    if (vis[v].checked) visChecked++;
  }
  var master = document.getElementById('sjListChkAll');
  if (master) {
    master.disabled = vis.length === 0;
    master.checked = (vis.length > 0 && visChecked === vis.length);
    master.indeterminate = (visChecked > 0 && visChecked < vis.length);
  }
  var cntEl = document.getElementById('sjListSelCount');
  if (cntEl) cntEl.innerText = selCount + ' SJ dipilih (' + selPcs + ' PCS)';
  var btn = document.getElementById('btnBulkTerimaSJ');
  if (btn) {
    btn.disabled = (selCount === 0);
    btn.innerText = selCount > 0 ? ('✅ Terima Lengkap Massal (' + selCount + ' SJ)') : '✅ Terima Lengkap Massal';
  }
}

function handleBulkTerimaSuratJalan(btnEl) {
  var perms = getStagePermissions();
  if (!perms.canPacking && !perms.canSeeFinance) {
    showToast('Akses ditolak: Khusus Bagian Packing / Admin / Owner.', 'error');
    return;
  }
  var chks = document.querySelectorAll('.sj-list-chk:checked');
  var sjList = (window.cachedSJData && window.cachedSJData.suratJalanList) || [];
  var sjMap = {};
  sjList.forEach(function(s) { sjMap[s.noSuratJalan] = s; });

  var targets = [];
  var totalSisaAll = 0;
  for (var i = 0; i < chks.length; i++) {
    var noSj = chks[i].getAttribute('data-sj');
    var sj = sjMap[noSj];
    if (!sj || sj.statusPenerimaan === 'LENGKAP') continue;
    var linesPayload = [];
    (sj.lines || []).forEach(function(ln) {
      if ((parseInt(ln.sisaBelum, 10) || 0) > 0) {
        linesPayload.push({
          kirimId: ln.kirimId,
          orderId: ln.orderId,
          jmlTerimaBaru: parseInt(ln.sisaBelum, 10) || 0
        });
        totalSisaAll += (parseInt(ln.sisaBelum, 10) || 0);
      }
    });
    if (linesPayload.length > 0) {
      targets.push({ noSuratJalan: sj.noSuratJalan, lines: linesPayload });
    }
  }

  if (targets.length === 0) {
    showToast('Centang minimal 1 Surat Jalan yang belum lengkap.', 'error');
    return;
  }
  if (!confirm('Konfirmasi TERIMA LENGKAP MASSAL untuk ' + targets.length + ' Surat Jalan (' + totalSisaAll + ' PCS)?\nSeluruh sisa item pada Surat Jalan tercentang akan otomatis ditandai LENGKAP hari ini.')) return;

  var todayStr = getWibTodayYMD_();
  var origText = btnEl ? btnEl.innerText : '✅ Terima Lengkap Massal';
  if (btnEl) btnEl.disabled = true;

  runSequentialTasks_(targets, function(t, idx, total) {
    if (btnEl) btnEl.innerText = '⏳ Menerima ' + (idx + 1) + '/' + total + '...';
    return callBackend('apiTerimaSuratJalan', {
      noSuratJalan: t.noSuratJalan,
      tanggalTerima: todayStr,
      catatan: 'Terima Lengkap Massal (Checklist Packing)',
      lines: t.lines
    });
  }).then(function(summary) {
    if (btnEl) btnEl.innerText = origText;
    if (summary.errors.length > 0) {
      showToast('Berhasil ' + summary.okCount + ' SJ, gagal ' + summary.errors.length + ' SJ.', 'warning');
    } else {
      showToast('✅ ' + summary.okCount + ' Surat Jalan (' + totalSisaAll + ' PCS) berhasil diterima lengkap!', 'success');
    }
    loadSuratJalanView(document.getElementById('viewContainer'));
  });
}

// MODAL BUAT SURAT JALAN (DIPISAH ANTARA ORDER ONLINE & ORDER OFFLINE SPK)
function getWibTodayYMD_() {
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
}

function computeNextSuratJalanPreview_(ymd) {
  var cleanYmd = /^\d{4}-\d{2}-\d{2}$/.test(String(ymd || '').trim()) ? String(ymd).trim() : getWibTodayYMD_();
  var compact = cleanYmd.replace(/[^0-9]/g, '').slice(0, 8);
  var prefix = 'SJ-KNV-' + compact + '-';
  var list = (window.cachedSJData && window.cachedSJData.suratJalanList) || [];
  var maxNum = 0;
  var uniqueCount = 0;
  var seen = {};
  for (var i = 0; i < list.length; i++) {
    var noSj = String((list[i] && list[i].noSuratJalan) || '').trim();
    if (noSj.indexOf(prefix) !== 0) continue;
    if (!seen[noSj]) {
      seen[noSj] = true;
      uniqueCount++;
    }
    var m = noSj.match(/(?:KLOTER\s*|-?)(\d+)\s*$/i);
    if (m) {
      var n = parseInt(m[1], 10) || 0;
      if (n > maxNum) maxNum = n;
    }
  }
  var nextNum = Math.max(maxNum, uniqueCount) + 1;
  return prefix + String(nextNum).padStart(2, '0');
}

function updateCreateSuratJalanKloterPreview(ymdVal) {
  var el = document.getElementById('sjKloterPreviewText');
  if (!el) return;
  el.textContent = computeNextSuratJalanPreview_(ymdVal);
}

function openCreateSuratJalanModal(modeType) {
  var activeMode = modeType || 'Online';
  var data = window.cachedSJData || {};
  var ready = data.readyOrders || [];
  var today = getWibTodayYMD_();
  var initialKloterPreview = computeNextSuratJalanPreview_(today);

  var matchingIndices = [];
  for (var rIdx = 0; rIdx < ready.length; rIdx++) {
    if ((ready[rIdx].tipeOrder || 'Online') === activeMode) {
      matchingIndices.push(rIdx);
    }
  }

  var escAttr_ = function(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  var customerFilterHtml = '';
  if (activeMode === 'Online') {
    var custMap = {};
    matchingIndices.forEach(function(idx) {
      var rawName = String((ready[idx] && ready[idx].namaPelanggan) || 'Tanpa Nama').trim() || 'Tanpa Nama';
      var key = rawName.toLowerCase();
      if (!custMap[key]) custMap[key] = { key: key, label: rawName, count: 0 };
      custMap[key].count++;
    });
    var custList = Object.keys(custMap).map(function(k) { return custMap[k]; });
    custList.sort(function(a, b) { return a.label.localeCompare(b.label); });

    var onlyOpts = custList.map(function(c) {
      return '<option value="ONLY::' + escAttr_(c.key) + '">Hanya: ' + escAttr_(c.label) + ' (' + c.count + ' order)</option>';
    }).join('');
    var exclOpts = custList.map(function(c) {
      return '<option value="EXCLUDE::' + escAttr_(c.key) + '">Kecuali: ' + escAttr_(c.label) + '</option>';
    }).join('');

    customerFilterHtml =
      '<select id="sjCustomerFilter" class="select-control" onchange="applySuratJalanCustomerFilter(this.value)" title="Filter berdasarkan nama konsumen" style="font-size:11px;padding:4px 8px;min-width:190px;max-width:250px;">' +
        '<option value="ALL">Semua Konsumen (' + matchingIndices.length + ')</option>' +
        (onlyOpts ? '<optgroup label="Tampilkan Hanya 1 Konsumen">' + onlyOpts + '</optgroup>' : '') +
        (exclOpts ? '<optgroup label="Pisahkan (Kecuali Konsumen)">' + exclOpts + '</optgroup>' : '') +
      '</select>';
  }

  var selectAllBarHtml = '';
  var rowsHtml = '';
  if (matchingIndices.length === 0) {
    rowsHtml = '<p style="padding:20px;text-align:center;color:var(--text-muted);">Belum ada antrean <strong>Order ' + activeMode + '</strong> yang sudah diproses sampai <strong>QC OK</strong>.</p>';
  } else {
    selectAllBarHtml =
      '<div style="position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;background:#f8fafc;border-bottom:1px solid #e2e8f0;">' +
        '<label for="sjChkAll" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;font-weight:700;color:var(--text-main);margin:0;">' +
          '<input type="checkbox" id="sjChkAll" onchange="toggleAllSuratJalanOrders(this.checked)" style="width:18px;height:18px;cursor:pointer;">' +
          '<span id="sjChkAllLabel">Pilih Semua Order (' + matchingIndices.length + ' antrean)</span>' +
        '</label>' +
        '<span id="sjSelectedSummary" style="font-size:11px;font-weight:700;color:var(--primary);">Terpilih: 0 / ' + matchingIndices.length + ' order (0 PCS)</span>' +
      '</div>';
    rowsHtml = matchingIndices.map(function(idx) {
      var ord = ready[idx];
      var custKey = String(ord.namaPelanggan || 'Tanpa Nama').trim().toLowerCase() || 'tanpa nama';
      return '<div class="sj-ord-row" data-cust-key="' + escAttr_(custKey) + '" style="display:grid;grid-template-columns:28px 1.1fr 1.1fr 1fr 72px;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid #f1f5f9;">' +
        '<input type="checkbox" class="sj-ord-chk" data-idx="' + idx + '" id="sjChk_' + idx + '" onchange="syncSuratJalanSelectAllState()" style="width:18px;height:18px;cursor:pointer;">' +
        '<label for="sjChk_' + idx + '" style="cursor:pointer;font-size:12px;">' +
          '<strong>' + ord.nomorOrder + '</strong> <span style="background:#dcfce7;color:#15803d;font-size:9px;font-weight:800;padding:1px 5px;border-radius:4px;">✓ QC OK</span> ' +
          (activeMode === 'Offline' ? '<span style="color:#dc2626;font-size:10px;font-weight:700;">DL: ' + (ord.deadline || '-') + '</span>' : '') + '<br>' +
          '<small style="color:var(--text-muted);">' + ord.namaPelanggan + ' (Sisa: ' + ord.sisaSiapKirim + ' PCS)</small>' +
        '</label>' +
        '<div>' +
          '<select id="sjModel_' + idx + '" class="select-control" style="width:100%;font-size:11px;padding:4px 6px;">' +
            buildMasterModelOptions(ord.defaultModel) +
          '</select>' +
        '</div>' +
        '<div>' +
          '<select id="sjLengan_' + idx + '" class="select-control" style="width:100%;font-size:11px;padding:4px 6px;">' +
            buildPricelistLenganOptions(ord.defaultLengan) +
          '</select>' +
        '</div>' +
        '<div>' +
          '<input type="number" id="sjPcs_' + idx + '" class="input-control" oninput="syncSuratJalanSelectAllState()" style="width:100%;font-size:12px;padding:4px 6px;" min="1" max="' + ord.sisaSiapKirim + '" value="' + ord.sisaSiapKirim + '">' +
        '</div>' +
      '</div>';
    }).join('') +
    (activeMode === 'Online'
      ? '<p id="sjCustomerFilterEmpty" style="display:none;padding:20px;text-align:center;color:var(--text-muted);margin:0;">Tidak ada antrean Order Online yang cocok dengan filter konsumen ini.</p>'
      : '');
  }

  var content =
    '<div class="modal-card" style="max-width:780px;width:95vw;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">Buat Surat Jalan Konveksi — Order ' + activeMode + '</h3>' +
          '<small style="color:var(--text-muted);">' + (activeMode === 'Online' ? 'Format Ringkas (Tanpa No. Order & Pelanggan)' : 'Format Detail SPK (Gambar Desain, Kerah & Deadline)') + ' • Maklun Print Press dikecualikan</small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="display:flex;gap:8px;margin-bottom:14px;">' +
          '<button type="button" class="btn ' + (activeMode === 'Online' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" style="flex:1;" onclick="openCreateSuratJalanModal(\'Online\')">📦 Order Online (Ringkas)</button>' +
          '<button type="button" class="btn ' + (activeMode === 'Offline' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" style="flex:1;" onclick="openCreateSuratJalanModal(\'Offline\')">🎨 Order Offline (SPK Detail & Gambar)</button>' +
        '</div>' +
        '<form onsubmit="handleSaveSuratJalanBatch(event)">' +
          '<div style="display:grid;grid-template-columns:1.3fr 0.9fr 1fr;gap:10px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Nama Mitra Konveksi Makloon *</label>' +
              '<input type="text" id="sjNamaKonveksi" class="input-control" style="width:100%;" required placeholder="Contoh: Konveksi Pak Budi / Konveksi Jaya">' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Tanggal Kirim *</label>' +
              '<input type="date" id="sjTanggalKirim" class="input-control" style="width:100%;" value="' + today + '" onchange="updateCreateSuratJalanKloterPreview(this.value)" oninput="updateCreateSuratJalanKloterPreview(this.value)" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Sesi Kirim</label>' +
              '<select id="sjSesiKirim" class="select-control" style="width:100%;">' +
                buildSjSesiOptionsHtml_('KLOTER 1', false) +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="margin:-4px 0 10px;font-size:11.5px;color:#475569;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<span>📋 Nomor Surat Jalan terbit otomatis:</span>' +
            '<strong id="sjKloterPreviewText" style="color:var(--primary);background:#eef2ff;padding:2px 8px;border-radius:6px;">' + initialKloterPreview + '</strong>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">' +
            '<label style="font-size:12px;font-weight:700;color:var(--primary);">Pilih Order ' + activeMode + ' & Model Jersey yang Dikirim:</label>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              customerFilterHtml +
              '<button type="button" class="btn btn-secondary btn-sm" style="font-size:10px;padding:3px 8px;" onclick="quickAddMasterModel()">+ Tambah Model Dropdown</button>' +
            '</div>' +
          '</div>' +
          '<div style="border:1px solid var(--border-color);border-radius:10px;max-height:280px;overflow-y:auto;margin-bottom:12px;background:#fff;">' +
            selectAllBarHtml +
            rowsHtml +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan Surat Jalan (Opsional)</label>' +
            '<input type="text" id="sjCatatan" class="input-control" style="width:100%;" placeholder="Contoh: Kirim sesi pagi, kerah rib hitam">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSubmitSJ" ' + (matchingIndices.length === 0 ? 'disabled' : '') + '>Terbitkan Surat Jalan ' + activeMode + '</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
  syncSuratJalanSelectAllState();
}

function applySuratJalanCustomerFilter(val) {
  var rows = document.querySelectorAll('.sj-ord-row');
  var filterVal = String(val || 'ALL');
  var isOnly = filterVal.indexOf('ONLY::') === 0;
  var isExclude = filterVal.indexOf('EXCLUDE::') === 0;
  var targetKey = isOnly ? filterVal.slice(6) : (isExclude ? filterVal.slice(9) : '');

  var visibleCount = 0;
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    var rowKey = String(row.getAttribute('data-cust-key') || '');
    var show = true;
    if (isOnly) show = (rowKey === targetKey);
    else if (isExclude) show = (rowKey !== targetKey);

    row.style.display = show ? 'grid' : 'none';
    if (show) {
      visibleCount++;
    } else {
      // Uncheck hidden rows so filtered-out customers (e.g. Riseon) can never be accidentally sent
      var chk = row.querySelector('.sj-ord-chk');
      if (chk) chk.checked = false;
    }
  }

  var emptyEl = document.getElementById('sjCustomerFilterEmpty');
  if (emptyEl) emptyEl.style.display = (rows.length > 0 && visibleCount === 0) ? 'block' : 'none';

  var lblEl = document.getElementById('sjChkAllLabel');
  if (lblEl) lblEl.innerText = 'Pilih Semua Order (' + visibleCount + ' antrean)';

  syncSuratJalanSelectAllState();
}

function toggleAllSuratJalanOrders(checked) {
  var boxes = document.querySelectorAll('.sj-ord-chk');
  for (var i = 0; i < boxes.length; i++) {
    var row = boxes[i].closest ? boxes[i].closest('.sj-ord-row') : null;
    var isVisible = !row || row.style.display !== 'none';
    boxes[i].checked = isVisible ? !!checked : false;
  }
  syncSuratJalanSelectAllState();
}

function syncSuratJalanSelectAllState() {
  var boxes = document.querySelectorAll('.sj-ord-chk');
  var total = 0;
  var checkedCount = 0;
  var totalPcs = 0;
  for (var i = 0; i < boxes.length; i++) {
    var row = boxes[i].closest ? boxes[i].closest('.sj-ord-row') : null;
    if (row && row.style.display === 'none') continue;
    total++;
    if (boxes[i].checked) {
      checkedCount++;
      var idx = boxes[i].getAttribute('data-idx');
      var pcsEl = document.getElementById('sjPcs_' + idx);
      var pcsVal = pcsEl ? (parseInt(pcsEl.value, 10) || 0) : 0;
      if (pcsVal > 0) totalPcs += pcsVal;
    }
  }
  var chkAll = document.getElementById('sjChkAll');
  if (chkAll) {
    chkAll.checked = (total > 0 && checkedCount === total);
    chkAll.indeterminate = (checkedCount > 0 && checkedCount < total);
    chkAll.disabled = (total === 0);
  }
  var summaryEl = document.getElementById('sjSelectedSummary');
  if (summaryEl) {
    summaryEl.innerText = 'Terpilih: ' + checkedCount + ' / ' + total + ' order (' + totalPcs + ' PCS)';
  }
}

function handleSaveSuratJalanBatch(e) {
  e.preventDefault();
  var ready = (window.cachedSJData && window.cachedSJData.readyOrders) || [];
  var chks = document.querySelectorAll('.sj-ord-chk:checked');
  if (chks.length === 0) {
    showToast('Centang minimal 1 pesanan yang akan dikirim ke konveksi!', 'error');
    return;
  }

  var lines = [];
  chks.forEach(function(chk) {
    var idx = parseInt(chk.dataset.idx, 10);
    var ord = ready[idx];
    if (!ord) return;
    var mdl = document.getElementById('sjModel_' + idx).value;
    var lgn = document.getElementById('sjLengan_' + idx) ? document.getElementById('sjLengan_' + idx).value : '';
    var pcs = parseInt(document.getElementById('sjPcs_' + idx).value, 10) || 0;
    if (pcs > 0) {
      lines.push({ orderId: ord.orderId, nomorOrder: ord.nomorOrder, namaPelanggan: ord.namaPelanggan, namaModel: mdl, lengan: lgn, jmlPcs: pcs });
    }
  });

  var btn = document.getElementById('btnSubmitSJ');
  var sesiEl = document.getElementById('sjSesiKirim');
  var sesiVal = sesiEl ? sesiEl.value : 'KLOTER 1';
  var payload = {
    namaKonveksi: document.getElementById('sjNamaKonveksi').value.trim(),
    tanggal: document.getElementById('sjTanggalKirim').value,
    sesiKirim: sesiVal,
    isTambahanSore: sesiVal === 'SORE',
    catatan: document.getElementById('sjCatatan').value.trim() || '-',
    lines: lines
  };

  callBackend('apiCreateSuratJalanBatch', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadSuratJalanView(document.getElementById('viewContainer'));
  });
}

// MODAL PACKING CEK & TERIMA JAHITAN DARI KONVEKSI (DEFAULT 0 - CENTANG ITEM DATANG)
function openTerimaSuratJalanModal(noSJ) {
  var sj = (window.cachedSJData && window.cachedSJData.suratJalanList || []).find(function(x) { return x.noSuratJalan === noSJ; });
  if (!sj) return;
  window._activeTerimaSJData = sj;
  var todayStr = getWibTodayYMD_();
  var pendingLinesCount = 0;

  var rowsHtml = sj.lines.map(function(ln, idx) {
    var specParts = [ln.material || '-', ln.lengan || '-', 'Size ' + (ln.ukuran || '-'), ln.warnaAuto && ln.warnaAuto !== '-' ? ln.warnaAuto : ''].filter(Boolean);
    var specStr = specParts.join(' • ');
    var searchHay = [ln.nomorOrder, ln.namaPelanggan, ln.namaModel, ln.material, ln.lengan, ln.ukuran, ln.warnaAuto].join(' ').toLowerCase();

    if (ln.sisaBelum <= 0) {
      return '<div class="sj-terima-row" data-search="' + searchHay.replace(/"/g, '&quot;') + '" style="padding:8px 10px;border-bottom:1px solid #f1f5f9;font-size:12px;color:#15803d;background:#f0fdf4;display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
        '<div><strong>' + ln.nomorOrder + '</strong> (' + ln.namaPelanggan + ') — <strong>' + ln.namaModel + '</strong><div style="font-size:10.5px;color:#166534;">' + specStr + '</div></div>' +
        '<span style="font-weight:800;white-space:nowrap;">✓ Lengkap (' + ln.jmlKirim + '/' + ln.jmlKirim + ' PCS)</span>' +
      '</div>';
    }
    pendingLinesCount++;
    return '<div class="sj-terima-row" data-search="' + searchHay.replace(/"/g, '&quot;') + '" style="display:grid;grid-template-columns:28px 1.7fr 1fr 78px;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid #f1f5f9;font-size:12px;">' +
      '<input type="checkbox" class="sj-terima-chk" id="chkTerima_' + idx + '" data-idx="' + idx + '" data-sisa="' + ln.sisaBelum + '" onchange="toggleTerimaRowCheck(' + idx + ', this.checked)" style="width:18px;height:18px;cursor:pointer;">' +
      '<label for="chkTerima_' + idx + '" style="cursor:pointer;margin:0;">' +
        '<div><strong>' + ln.nomorOrder + '</strong> <span style="color:var(--text-muted);">(' + ln.namaPelanggan + ')</span></div>' +
        '<div style="font-weight:700;color:var(--primary);">' + ln.namaModel + '</div>' +
        '<div style="font-size:10.5px;color:var(--text-muted);">' + specStr + '</div>' +
      '</label>' +
      '<div style="font-size:11px;line-height:1.4;">' +
        'Kirim: <strong>' + ln.jmlKirim + '</strong><br>' +
        'Masuk: <strong style="color:#16a34a;">' + (ln.jmlKembali || 0) + '</strong> • Sisa: <strong style="color:#dc2626;">' + ln.sisaBelum + '</strong>' +
      '</div>' +
      '<div>' +
        '<input type="number" id="terimaPcs_' + idx + '" class="input-control sj-terima-inp" data-idx="' + idx + '" data-sisa="' + ln.sisaBelum + '" oninput="onTerimaPcsInput(' + idx + ', this.value)" style="width:100%;padding:4px 6px;font-weight:700;text-align:center;" min="0" max="' + ln.sisaBelum + '" value="0">' +
      '</div>' +
    '</div>';
  }).join('');

  var content =
    '<div class="modal-card" style="max-width:760px;width:96vw;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">Cek &amp; Terima Jahitan: ' + sj.noSuratJalan + '</h3>' +
          '<small style="color:var(--text-muted);">Dari Konveksi: <strong>' + sj.namaKonveksi + '</strong> • Centang item yang baru datang hari ini (default 0)</small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveTerimaSuratJalan(event, \'' + sj.noSuratJalan + '\')">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">' +
            '<input type="text" id="terimaSJSearch" class="input-control" style="flex:1;min-width:190px;font-size:12px;padding:6px 10px;" placeholder="🔍 Cari No. Order / Model / Bahan / Size / Warna..." oninput="filterTerimaSJRows(this.value)">' +
            (pendingLinesCount > 0 ?
              '<div style="display:flex;gap:6px;">' +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="toggleAllTerimaRows(true)">☑️ Pilih Semua (Lengkap)</button>' +
                '<button type="button" class="btn btn-secondary btn-sm" onclick="toggleAllTerimaRows(false)">⬜ Kosongkan Semua</button>' +
              '</div>' : '') +
          '</div>' +
          '<div style="border:1px solid var(--border-color);border-radius:10px;max-height:290px;overflow-y:auto;margin-bottom:10px;background:#fff;">' +
            (pendingLinesCount > 0 ?
              '<div style="position:sticky;top:0;z-index:2;display:grid;grid-template-columns:28px 1.7fr 1fr 78px;gap:8px;align-items:center;padding:8px 10px;background:#f8fafc;border-bottom:1px solid #cbd5e1;font-size:11px;font-weight:800;color:#475569;">' +
                '<input type="checkbox" id="chkTerimaHeaderAll" onchange="toggleAllTerimaRows(this.checked)" style="width:18px;height:18px;cursor:pointer;" title="Centang Semua Item Datang Lengkap">' +
                '<label for="chkTerimaHeaderAll" style="cursor:pointer;margin:0;">CENTANG SEMUA ITEM (' + pendingLinesCount + ' Baris)</label>' +
                '<div>INFO KIRIM</div>' +
                '<div style="text-align:center;">TERIMA</div>' +
              '</div>' : '') +
            rowsHtml +
          '</div>' +
          '<div id="terimaSJSummaryBar" style="background:#f8fafc;border:1px solid var(--border-color);border-radius:8px;padding:8px 12px;margin-bottom:10px;font-size:12px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;"></div>' +
          '<div style="display:grid;grid-template-columns:170px 1fr;gap:10px;margin-bottom:10px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Tanggal Terima *</label>' +
              '<input type="date" id="terimaSJTanggal" class="input-control" style="width:100%;" value="' + todayStr + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Catatan Gelombang Penerimaan</label>' +
              '<input type="text" id="terimaSJCat" class="input-control" style="width:100%;" placeholder="Contoh: Gelombang 1 datang dulu, sisa size XXL menyusul besok">' +
            '</div>' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnTerimaSJ" ' + (pendingLinesCount === 0 ? 'disabled' : '') + '>Simpan Penerimaan Gelombang</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
  updateTerimaSJSummary();
}

function toggleTerimaRowCheck(idx, isChecked) {
  var inp = document.getElementById('terimaPcs_' + idx);
  if (!inp) return;
  var maxSisa = parseInt(inp.getAttribute('data-sisa'), 10) || 0;
  inp.value = isChecked ? String(maxSisa) : '0';
  updateTerimaSJSummary();
}

function onTerimaPcsInput(idx, rawVal) {
  var inp = document.getElementById('terimaPcs_' + idx);
  var chk = document.getElementById('chkTerima_' + idx);
  if (!inp) return;
  var maxSisa = parseInt(inp.getAttribute('data-sisa'), 10) || 0;
  var val = parseInt(rawVal, 10);
  if (isNaN(val) || val < 0) val = 0;
  if (val > maxSisa) {
    val = maxSisa;
    inp.value = String(maxSisa);
  }
  if (chk) chk.checked = (val > 0);
  updateTerimaSJSummary();
}

function toggleAllTerimaRows(selectAll) {
  var chks = document.querySelectorAll('.sj-terima-chk');
  for (var i = 0; i < chks.length; i++) {
    var row = chks[i].closest ? chks[i].closest('.sj-terima-row') : null;
    if (row && row.style.display === 'none') continue;
    var idx = parseInt(chks[i].getAttribute('data-idx'), 10);
    chks[i].checked = !!selectAll;
    var inp = document.getElementById('terimaPcs_' + idx);
    if (inp) {
      var maxSisa = parseInt(inp.getAttribute('data-sisa'), 10) || 0;
      inp.value = selectAll ? String(maxSisa) : '0';
    }
  }
  updateTerimaSJSummary();
}

function filterTerimaSJRows(q) {
  var term = String(q || '').toLowerCase().trim();
  var rows = document.querySelectorAll('.sj-terima-row');
  for (var i = 0; i < rows.length; i++) {
    var hay = rows[i].getAttribute('data-search') || '';
    var match = (!term || hay.indexOf(term) !== -1);
    if (match) {
      rows[i].style.display = rows[i].querySelector('.sj-terima-chk') ? 'grid' : 'flex';
    } else {
      rows[i].style.display = 'none';
    }
  }
  updateTerimaSJSummary();
}

function updateTerimaSJSummary() {
  var sumBar = document.getElementById('terimaSJSummaryBar');
  var inps = document.querySelectorAll('.sj-terima-inp');
  var totalSisa = 0;
  var totalNow = 0;
  var checkedItems = 0;
  for (var i = 0; i < inps.length; i++) {
    var maxSisa = parseInt(inps[i].getAttribute('data-sisa'), 10) || 0;
    var val = Math.min(maxSisa, Math.max(0, parseInt(inps[i].value, 10) || 0));
    totalSisa += maxSisa;
    totalNow += val;
    if (val > 0) checkedItems++;
  }
  var visChks = [];
  var allChks = document.querySelectorAll('.sj-terima-chk');
  var visChecked = 0;
  for (var c = 0; c < allChks.length; c++) {
    var r = allChks[c].closest ? allChks[c].closest('.sj-terima-row') : null;
    if (r && r.style.display === 'none') continue;
    visChks.push(allChks[c]);
    if (allChks[c].checked) visChecked++;
  }
  var hdrChk = document.getElementById('chkTerimaHeaderAll');
  if (hdrChk) {
    hdrChk.disabled = visChks.length === 0;
    hdrChk.checked = (visChks.length > 0 && visChecked === visChks.length);
    hdrChk.indeterminate = (visChecked > 0 && visChecked < visChks.length);
  }
  var menyusul = Math.max(0, totalSisa - totalNow);
  if (sumBar) {
    sumBar.innerHTML =
      '<span>Item dicentang: <strong>' + checkedItems + ' baris</strong></span>' +
      '<span>Diterima Sekarang: <strong style="color:#16a34a;">' + totalNow + ' PCS</strong> &nbsp;|&nbsp; Menyusul Besok: <strong style="color:' + (menyusul > 0 ? '#d97706' : '#16a34a') + ';">' + menyusul + ' PCS</strong></span>';
  }
  var btn = document.getElementById('btnTerimaSJ');
  if (btn) btn.disabled = (totalNow <= 0);
}

function deleteSJReturnBatch(btn, sjIdx, batchIdx) {
  var sjList = (window.cachedSJData && window.cachedSJData.suratJalanList) || [];
  var sj = sjList[sjIdx];
  if (!sj || !sj.returnBatches || !sj.returnBatches[batchIdx]) return;
  var bt = sj.returnBatches[batchIdx];
  if (!confirm('Batalkan Gelombang #' + (batchIdx + 1) + ' (' + bt.tanggal + ' • ' + bt.totalPcs + ' PCS) pada ' + sj.noSuratJalan + '?\nSisa barang di konveksi dan status Surat Jalan akan dihitung ulang otomatis.')) return;

  callBackend('apiDeleteKonveksiReturnBatch', {
    noSuratJalan: sj.noSuratJalan,
    returnIds: bt.returnIds || []
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    loadSuratJalanView(document.getElementById('viewContainer'));
  });
}

function handleSaveTerimaSuratJalan(e, noSJ) {
  e.preventDefault();
  var sj = (window.cachedSJData && window.cachedSJData.suratJalanList || []).find(function(x) { return x.noSuratJalan === noSJ; });
  if (!sj) return;

  var lines = [];
  sj.lines.forEach(function(ln, idx) {
    if (ln.sisaBelum <= 0) return;
    var inp = document.getElementById('terimaPcs_' + idx);
    var val = inp ? (parseInt(inp.value, 10) || 0) : 0;
    if (val > 0) {
      lines.push({ kirimId: ln.kirimId, orderId: ln.orderId, jmlTerimaBaru: val, sisaSebelum: ln.sisaBelum });
    }
  });

  if (lines.length === 0) {
    showToast('Centang atau isi minimal 1 PCS barang yang diterima hari ini!', 'error');
    return;
  }

  var btn = document.getElementById('btnTerimaSJ');
  var tglTerima = document.getElementById('terimaSJTanggal') ? document.getElementById('terimaSJTanggal').value : '';
  callBackend('apiTerimaSuratJalan', {
    noSuratJalan: noSJ,
    tanggalTerima: tglTerima,
    lines: lines,
    catatan: document.getElementById('terimaSJCat').value.trim()
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadSuratJalanView(document.getElementById('viewContainer'));
  });
}

// PRINT / PDF SURAT JALAN KONVEKSI (ONLINE RINGKAS vs OFFLINE SPK DETAIL + FOTO)
function downloadSuratJalanImagesPDF(btn, noSJ) {
  var origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '⏳ PDF...';
  }
  callBackend('apiGenerateSuratJalanImagesPDF', noSJ).then(function(res) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
    if (!res || !res.base64) {
      showToast('Gagal membuat PDF gambar.', 'error');
      return;
    }
    var byteChars = atob(res.base64);
    var byteNumbers = new Array(byteChars.length);
    for (var i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    var byteArray = new Uint8Array(byteNumbers);
    var blob = new Blob([byteArray], { type: 'application/pdf' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = res.filename || ('GAMBAR_' + noSJ + '.pdf');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function() { URL.revokeObjectURL(url); }, 4000);
    showToast('PDF Gambar siap (' + res.totalImages + ' desain unik).', 'success');
  }).catch(function(err) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
    showToast('Gagal buat PDF Gambar: ' + (err.message || err), 'error');
  });
}

var ARTEES_SJ_LOGO_URI = '/gas/logo.svg';

function printSuratJalan(noSJ) {
  var sj = (window.cachedSJData && window.cachedSJData.suratJalanList || []).find(function(x) { return x.noSuratJalan === noSJ; });
  if (!sj) return;
  var win = window.open('', '_blank', 'width=900,height=820');
  var isOffline = (sj.tipeSuratJalan === 'Offline');
  var sjPrintSesiKey = resolveSjSesiKey_(sj);
  var sjPrintSesiLabel = getSjSesiLabel_(sjPrintSesiKey);
  var sjPrintBadgeHtml = getSjSesiBadgeHtml_(sjPrintSesiKey);

  var minRows = 9;
  var groupedLines = aggregateSuratJalanRows(sj.lines || [], function(ln) {
    return [ln.namaModel || '-', ln.material || '-', ln.lengan || '-', ln.ukuran || '-', ln.warnaAuto || '-'].join('|');
  }, 'jmlKirim');
  var dataRowsHtml = groupedLines.map(function(ln) {
    return '<tr>' +
      '<td style="font-weight:600;">' + (ln.namaModel || '-') + '</td>' +
      '<td>' + (ln.material || '-') + '</td>' +
      '<td style="text-align:center;font-weight:600;">' + (ln.lengan || '-') + '</td>' +
      '<td style="text-align:center;font-weight:700;">' + (ln.ukuran || '-') + '</td>' +
      '<td style="text-align:center;font-weight:700;">' + (ln.jmlKirim || 0) + '</td>' +
      '<td style="text-align:center;font-weight:600;">' + (ln.warnaAuto || '-') + '</td>' +
    '</tr>';
  }).join('');

  var emptyRowsCount = Math.max(0, minRows - groupedLines.length);
  var emptyRowsHtml = '';
  for (var e = 0; e < emptyRowsCount; e++) {
    emptyRowsHtml += '<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td><td></td></tr>';
  }

  var offlinePhotosHtml = '';
  if (isOffline) {
    var specBlocks = sj.lines.map(function(ln, i) {
      var sp = ln.specDetail || {};
      var ph = function(url, lbl) {
        return '<div style="border:1px solid #cbd5e1;border-radius:6px;padding:6px;text-align:center;">' +
          '<div style="font-size:10px;font-weight:bold;margin-bottom:4px;">' + lbl + '</div>' +
          (url ? '<img src="' + url + '" style="width:100%;height:130px;object-fit:contain;background:#f8fafc;border-radius:4px;">' : '<div style="height:130px;display:flex;align-items:center;justify-content:center;background:#f8fafc;color:#94a3b8;font-size:11px;">Tidak ada foto</div>') +
        '</div>';
      };
      return '<div style="border:1.5px solid #0f172a;border-radius:8px;padding:12px;margin:12px 0;page-break-inside:avoid;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #e2e8f0;padding-bottom:6px;margin-bottom:8px;">' +
          '<strong>#' + (i + 1) + ' — ' + ln.namaModel + ' (' + ln.jmlKirim + ' PCS)</strong>' +
          '<span style="background:#fee2e2;color:#dc2626;padding:2px 8px;border-radius:4px;font-weight:bold;font-size:11px;">DEADLINE: ' + (ln.deadline || '-') + '</span>' +
        '</div>' +
        (ln.catatanOrder && ln.catatanOrder !== '-' ? '<div style="background:#fefce8;border:1px solid #fef08a;padding:5px 8px;border-radius:5px;font-size:11px;margin-bottom:8px;"><strong>Catatan:</strong> ' + ln.catatanOrder + '</div>' : '') +
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;">' +
          ph(sp.fotoDepan, '1. Desain Depan') +
          ph(sp.fotoBelakang, '2. Desain Belakang') +
          ph(sp.fotoKerah, '3. Model Kerah') +
          ph(sp.fotoBawah, '4. Model Celana/Bawah') +
        '</div>' +
      '</div>';
    }).join('');
    offlinePhotosHtml = '<div style="page-break-before:always;padding-top:10px;">' +
      '<div style="font-size:14px;font-weight:800;margin-bottom:8px;border-bottom:2px solid #0f172a;padding-bottom:4px;">LAMPIRAN REFERENSI SPK OFFLINE — ' + sj.noSuratJalan + (sjPrintSesiLabel ? ' (' + sjPrintSesiLabel + ')' : '') + '</div>' +
      specBlocks +
    '</div>';
  }

  win.document.write(
    '<!DOCTYPE html><html><head><title>Surat Jalan ' + sj.noSuratJalan + '</title>' +
    '<style>' +
      '@page{size:A4 portrait;margin:10mm;}' +
      '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
      'body{font-family:Arial,Helvetica,sans-serif;margin:0;padding:18px;color:#0a0a0a;background:#fff;}' +
      '.sj-sheet{position:relative;border:2px solid #1e293b;border-radius:14px;overflow:hidden;background:#fff;padding-bottom:26px;}' +
      '.sj-top{display:flex;justify-content:space-between;align-items:flex-start;}' +
      '.sj-brand-wrap{position:relative;display:flex;align-items:center;}' +
      '.sj-brand-box{background:#0a0a0a;color:#fff;padding:12px 46px 12px 18px;display:flex;align-items:center;gap:14px;clip-path:polygon(0 0,100% 0,88% 100%,0 100%);min-width:300px;}' +
      '.sj-logo-img{max-height:46px;max-width:130px;width:auto;height:auto;object-fit:contain;display:block;}' +
      '.sj-brand-sep{width:1.5px;height:36px;background:rgba(255,255,255,0.65);}' +
      '.sj-brand-name{font-size:21px;font-weight:900;letter-spacing:4px;font-family:"Segoe UI",Arial,sans-serif;}' +
      '.sj-title-wrap{padding:18px 26px 0 0;text-align:right;flex:1;}' +
      '.sj-title-text{font-size:32px;font-weight:900;font-style:italic;letter-spacing:1.5px;line-height:1;color:#0a0a0a;border-bottom:2.5px solid #475569;padding-bottom:6px;display:inline-block;min-width:260px;}' +
      '.sj-meta{padding:18px 26px 10px;font-size:13px;font-weight:800;line-height:1.9;}' +
      '.sj-meta-row{display:flex;align-items:center;gap:8px;}' +
      '.sj-meta-lbl{width:90px;display:inline-block;}' +
      '.sj-meta-val{border-bottom:1.5px solid #0a0a0a;min-width:190px;padding:0 6px;font-weight:700;}' +
      '.sj-table-wrap{padding:4px 26px 14px;}' +
      'table.sj-tbl{width:100%;border-collapse:collapse;border:2px solid #0a0a0a;}' +
      'table.sj-tbl th{background:#0a0a0a;color:#fff;font-size:12.5px;font-weight:800;letter-spacing:0.6px;padding:9px 8px;border:1.5px solid #334155;text-align:center;}' +
      'table.sj-tbl td{border:1.5px solid #1e293b;padding:7px 8px;font-size:12.5px;height:28px;}' +
      '.sj-total-row{display:flex;align-items:center;justify-content:center;gap:12px;margin:10px 26px 24px;}' +
      '.sj-bar-left{height:16px;flex:1;background:linear-gradient(90deg,transparent,#cbd5e1);clip-path:polygon(0 0,94% 0,100% 100%,0 100%);}' +
      '.sj-bar-right{height:16px;flex:1;background:linear-gradient(270deg,transparent,#cbd5e1);clip-path:polygon(6% 0,100% 0,100% 100%,0 100%);}' +
      '.sj-total-pill{display:flex;align-items:center;gap:12px;background:#e2e8f0;padding:4px 6px 4px 18px;border-radius:999px;font-weight:900;font-size:14px;letter-spacing:0.5px;}' +
      '.sj-total-box{background:#fff;border:2.5px solid #0a0a0a;border-radius:999px;min-width:110px;padding:4px 16px;text-align:center;font-size:15px;font-weight:900;}' +
      '.sj-signs{display:grid;grid-template-columns:1fr 1fr;gap:40px;padding:8px 40px 6px;text-align:center;font-size:13px;font-weight:800;}' +
      '.sj-sign-line{margin-top:52px;font-weight:700;}' +
      '@media print{.no-print{display:none;}body{padding:0;}}' +
    '</style></head><body>' +
    '<div class="sj-sheet">' +
      '<div class="sj-top">' +
        '<div class="sj-brand-wrap">' +
          '<div class="sj-brand-box">' +
            '<img class="sj-logo-img" src="' + ARTEES_SJ_LOGO_URI + '" alt="ARTEES">' +
            '<div class="sj-brand-sep"></div>' +
            '<div class="sj-brand-name">ARTEES</div>' +
          '</div>' +
        '</div>' +
        '<div class="sj-title-wrap"><div class="sj-title-text">SURAT JALAN</div>' +
          (sjPrintBadgeHtml ? '<div style="margin-top:6px;">' + sjPrintBadgeHtml + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="sj-meta">' +
        '<div class="sj-meta-row"><span class="sj-meta-lbl">TANGGAL</span><span>:</span><span class="sj-meta-val">' + (sj.tanggal || '-') + '</span></div>' +
        '<div class="sj-meta-row"><span class="sj-meta-lbl">NO. SURAT</span><span>:</span><span class="sj-meta-val">' + (sj.noSuratJalan || '-') + (sjPrintSesiLabel ? ' • ' + sjPrintSesiLabel : '') + '</span></div>' +
      '</div>' +
      '<div class="sj-table-wrap">' +
        '<table class="sj-tbl">' +
          '<thead><tr>' +
            '<th style="width:24%;">MODEL JERSEY</th>' +
            '<th style="width:20%;">BAHAN</th>' +
            '<th style="width:16%;">LENGAN</th>' +
            '<th style="width:12%;">SIZE</th>' +
            '<th style="width:11%;">QUANTITY</th>' +
            '<th style="width:17%;">WARNA</th>' +
          '</tr></thead>' +
          '<tbody>' + dataRowsHtml + emptyRowsHtml + '</tbody>' +
        '</table>' +
      '</div>' +
      '<div class="sj-total-row">' +
        '<div class="sj-bar-left"></div>' +
        '<div class="sj-total-pill"><span>TOTAL QUANTITY :</span><div class="sj-total-box">' + (sj.totalKirim || 0) + ' PCS</div></div>' +
        '<div class="sj-bar-right"></div>' +
      '</div>' +
      '<div class="sj-signs">' +
        '<div>MENGETAHUI,<div class="sj-sign-line">( &nbsp;&nbsp;&nbsp;&nbsp;' + (sj.namaKonveksi || '') + '&nbsp;&nbsp;&nbsp;&nbsp; )</div></div>' +
        '<div>HORMAT KAMI,<div class="sj-sign-line">( &nbsp;&nbsp;&nbsp;&nbsp;QC ARTEES&nbsp;&nbsp;&nbsp;&nbsp; )</div></div>' +
      '</div>' +
    '</div>' +
    offlinePhotosHtml +
    '<div class="no-print" style="margin-top:20px;text-align:center;"><button onclick="window.print()" style="padding:10px 24px;background:#0a0a0a;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:bold;">🖨️ Cetak / Simpan PDF</button></div>' +
    '</body></html>'
  );
  win.document.close();
}

// TAB 2: REKAP & INVOICE JAHIT MINGGUAN (SABTU) - KHUSUS OWNER & ADMIN
window.sjRekapChartMetric = window.sjRekapChartMetric || 'pcs';

function renderRekapInvoiceSabtuTab() {
  var box = document.getElementById('suratJalanContentBox');
  if (!box || !window.cachedSJData) return;

  var list = window.cachedSJData.suratJalanList || [];
  var konveksiNames = [];
  var seenK = {};
  list.forEach(function(sj) {
    if (sj.namaKonveksi && !seenK[sj.namaKonveksi]) {
      seenK[sj.namaKonveksi] = true;
      konveksiNames.push(sj.namaKonveksi);
    }
  });
  konveksiNames.sort(function(a, b) { return a.localeCompare(b, 'id'); });

  box.innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:10px;margin-bottom:16px;background:#f8fafc;padding:12px 14px;border-radius:10px;border:1px solid var(--border-color);">' +
      '<div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap;">' +
        '<div><label style="font-size:11px;font-weight:700;display:block;margin-bottom:3px;">Mitra Konveksi</label>' +
          '<select id="invFilterKonveksi" class="select-control" style="font-size:12px;padding:5px 10px;" onchange="computeRekapInvoiceSabtu()">' +
            '<option value="all">Semua Mitra Konveksi</option>' +
            konveksiNames.map(function(k) { return '<option value="' + escExcelHtml_(k) + '">' + escExcelHtml_(k) + '</option>'; }).join('') +
          '</select>' +
        '</div>' +
        '<div><label style="font-size:11px;font-weight:700;display:block;margin-bottom:3px;">Status Tagihan</label>' +
          '<select id="invFilterStatus" class="select-control" style="font-size:12px;padding:5px 10px;" onchange="computeRekapInvoiceSabtu()">' +
            '<option value="unpaid" selected>Belum Dibayar (Rekap Sabtu)</option>' +
            '<option value="paid">Sudah Lunas</option>' +
          '</select>' +
        '</div>' +
        '<div><label style="font-size:11px;font-weight:700;display:block;margin-bottom:3px;">Periode Surat Jalan</label>' +
          '<select id="invFilterPeriode" class="select-control" style="font-size:12px;padding:5px 10px;" onchange="computeRekapInvoiceSabtu()">' +
            '<option value="all" selected>Semua Periode</option>' +
            '<option value="week">Minggu Ini (Sen–Min)</option>' +
            '<option value="7days">7 Hari Terakhir</option>' +
            '<option value="month">Bulan Ini</option>' +
          '</select>' +
        '</div>' +
        '<div><label style="font-size:11px;font-weight:700;display:block;margin-bottom:3px;">Cari Model / Mitra</label>' +
          '<input type="text" id="invSearchInput" class="input-control" style="font-size:12px;padding:5px 10px;min-width:185px;" placeholder="Ketik nama model / konveksi..." oninput="computeRekapInvoiceSabtu()">' +
        '</div>' +
      '</div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button class="btn btn-secondary btn-sm" onclick="printInvoiceJahitSabtu()">🧾 Cetak Invoice Jahit</button>' +
        '<button class="btn btn-primary btn-sm" id="btnBayarInvoiceSabtu" onclick="handleBayarInvoiceSabtu()">✅ Bayar & Masuk Buku Kas</button>' +
      '</div>' +
    '</div>' +
    '<div id="invRekapDashboardBox"></div>' +
    '<div id="invRekapTableBox"></div>';

  computeRekapInvoiceSabtu();
}

window.sjRekapPageState = window.sjRekapPageState || { page: 1, pageSize: 25 };

function normalizeSjIsoDate_(rawDate) {
  var s = String(rawDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return m[3] + '-' + m[2] + '-' + m[1];
  return s.slice(0, 10);
}

function matchesRekapPeriode_(rawDate, periode) {
  if (!periode || periode === 'all') return true;
  var iso = normalizeSjIsoDate_(rawDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return true;

  var now = new Date();
  var fmt = function(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  var todayIso = fmt(now);

  if (periode === 'month') {
    return iso.slice(0, 7) === todayIso.slice(0, 7);
  }
  if (periode === '7days') {
    var d7 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return iso >= fmt(d7) && iso <= todayIso;
  }
  if (periode === 'week') {
    var dow = now.getDay(); // 0=Min, 1=Sen, ...
    var diffToMon = dow === 0 ? 6 : (dow - 1);
    var mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon);
    var sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return iso >= fmt(mon) && iso <= fmt(sun);
  }
  return true;
}

function formatCompactRp_(val) {
  var n = Number(val) || 0;
  if (n >= 1000000) return 'Rp ' + (Math.round((n / 1000000) * 10) / 10).toString().replace('.', ',') + 'jt';
  if (n >= 1000) return 'Rp ' + Math.round(n / 1000) + 'rb';
  return 'Rp ' + n.toLocaleString('id-ID');
}

function switchRekapChartMetric(metric) {
  window.sjRekapChartMetric = (metric === 'rp') ? 'rp' : 'pcs';
  if (window.currentRekapGroupedLines) {
    renderRekapJahitDashboard_(window.currentRekapGroupedLines);
  }
}

function filterRekapByKonveksi(konvName) {
  var sel = document.getElementById('invFilterKonveksi');
  if (!sel) return;
  sel.value = (sel.value === konvName) ? 'all' : konvName;
  computeRekapInvoiceSabtu();
}

function renderRekapJahitDashboard_(groupedLines) {
  var dashBox = document.getElementById('invRekapDashboardBox');
  if (!dashBox) return;

  if (!groupedLines || groupedLines.length === 0) {
    dashBox.innerHTML = '';
    return;
  }

  var metric = window.sjRekapChartMetric === 'rp' ? 'rp' : 'pcs';
  var isRp = metric === 'rp';

  var totalPcs = 0;
  var grandTotal = 0;
  var onlinePcs = 0;
  var offlinePcs = 0;
  var unpricedCount = 0;
  var pricedCount = 0;
  var uniqueSjAll = {};
  var konvMap = {};
  var dateMap = {};
  var allLunas = true;

  groupedLines.forEach(function(g) {
    if (!g.isLunas) allLunas = false;
    totalPcs += g.jmlKembali;
    grandTotal += g.subtotal;
    if ((parseFloat(g.tarifPcs) || 0) <= 0) unpricedCount++;
    else pricedCount++;

    var kName = g.namaKonveksi || '-';
    if (!konvMap[kName]) konvMap[kName] = { nama: kName, pcs: 0, rp: 0, models: 0, sjSet: {} };
    konvMap[kName].pcs += g.jmlKembali;
    konvMap[kName].rp += g.subtotal;
    konvMap[kName].models += 1;

    (g.sjDetails || []).forEach(function(d) {
      uniqueSjAll[d.noSuratJalan] = true;
      konvMap[kName].sjSet[d.noSuratJalan] = true;
    });

    (g.rawLines || []).forEach(function(raw) {
      var q = parseInt(raw.jmlKembali, 10) || 0;
      var t = parseFloat(raw.tarifPcs) || 0;
      if (String(raw.tipeOrder || 'Online').toLowerCase() === 'offline') offlinePcs += q;
      else onlinePcs += q;

      var iso = normalizeSjIsoDate_(raw.tanggal);
      if (iso) {
        if (!dateMap[iso]) dateMap[iso] = { iso: iso, label: iso.slice(8, 10) + '/' + iso.slice(5, 7), pcs: 0, rp: 0 };
        dateMap[iso].pcs += q;
        dateMap[iso].rp += (q * t);
      }
    });
  });

  var sjTotalCount = Object.keys(uniqueSjAll).length;
  var avgTarif = totalPcs > 0 ? Math.round(grandTotal / totalPcs) : 0;

  var konvArr = Object.keys(konvMap).map(function(k) {
    var x = konvMap[k];
    return {
      nama: x.nama,
      pcs: x.pcs,
      rp: x.rp,
      models: x.models,
      sjCount: Object.keys(x.sjSet).length,
      pctPcs: totalPcs > 0 ? Math.round((x.pcs / totalPcs) * 100) : 0
    };
  }).sort(function(a, b) {
    return isRp ? (b.rp - a.rp || b.pcs - a.pcs) : (b.pcs - a.pcs || b.rp - a.rp);
  });

  var topKonv = konvArr[0] || null;
  var konvSel = document.getElementById('invFilterKonveksi');
  var selectedKonv = konvSel ? konvSel.value : 'all';

  // 1. 4 KARTU KPI RINGKASAN
  var kpiHtml =
    '<div class="metrics-grid" style="margin-bottom:16px;">' +
      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box purple">🧵</div>' +
          '<span class="badge-trend">' + sjTotalCount + ' Surat Jalan</span>' +
        '</div>' +
        '<div class="metric-title">Total PCS Selesai (Akumulasi)</div>' +
        '<div class="metric-value">' + totalPcs.toLocaleString('id-ID') + ' <span style="font-size:14px;font-weight:600;">PCS</span></div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + groupedLines.length + ' Model • Online: <strong>' + onlinePcs + '</strong> | Offline: <strong>' + offlinePcs + '</strong></div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box ' + (allLunas ? 'green' : 'orange') + '">💰</div>' +
          '<span class="badge-trend" style="background:' + (allLunas ? '#dcfce7;color:#15803d;' : '#ffedd5;color:#c2410c;') + '">' + (allLunas ? 'Sudah Lunas' : 'Rekap Sabtu') + '</span>' +
        '</div>' +
        '<div class="metric-title">' + (allLunas ? 'Total Sudah Dibayar' : 'Estimasi Tagihan Jahit') + '</div>' +
        '<div class="metric-value" style="color:' + (allLunas ? '#16a34a' : 'var(--primary)') + ';">Rp ' + grandTotal.toLocaleString('id-ID') + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Rata-rata tarif: <strong>Rp ' + avgTarif.toLocaleString('id-ID') + ' / PCS</strong></div>' +
      '</div>' +

      '<div class="metric-card">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box blue">🏭</div>' +
          '<span class="badge-trend" style="background:#dbeafe;color:#1d4ed8;">' + (topKonv ? (topKonv.pctPcs + '% Porsi') : '0%') + '</span>' +
        '</div>' +
        '<div class="metric-title">' + (selectedKonv !== 'all' ? 'Mitra Konveksi Terpilih' : 'Mitra Konveksi Terlibat') + '</div>' +
        '<div class="metric-value" style="font-size:18px;line-height:1.3;">' + (selectedKonv !== 'all' ? escExcelHtml_(selectedKonv) : (konvArr.length + ' Mitra')) + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + (topKonv ? ('Terbanyak: <strong>' + escExcelHtml_(topKonv.nama) + '</strong> (' + topKonv.pcs + ' PCS)') : 'Belum ada data') + '</div>' +
      '</div>' +

      '<div class="metric-card" onclick="openMasterModelModal()" style="cursor:pointer;' + (unpricedCount > 0 ? 'border:1.5px solid #fbbf24;background:linear-gradient(135deg,#fffbeb,#ffffff);' : '') + '" title="Klik untuk atur Tarif Jahit di Master Model">' +
        '<div class="metric-card-header">' +
          '<div class="metric-icon-box ' + (unpricedCount > 0 ? 'red' : 'green') + '">🏷️</div>' +
          '<span class="badge-trend" style="background:' + (unpricedCount > 0 ? '#fee2e2;color:#dc2626;' : '#dcfce7;color:#15803d;') + '">' + (unpricedCount > 0 ? 'Perlu Diisi' : '100% Siap') + '</span>' +
        '</div>' +
        '<div class="metric-title">Kelengkapan Tarif Model</div>' +
        '<div class="metric-value" style="color:' + (unpricedCount > 0 ? '#dc2626' : '#16a34a') + ';">' + (unpricedCount > 0 ? (unpricedCount + ' Model Rp 0') : (pricedCount + ' / ' + groupedLines.length + ' Siap')) + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">' + (unpricedCount > 0 ? 'Klik kartu ini untuk atur Master Tarif Model' : 'Semua tarif model terisi lengkap') + '</div>' +
      '</div>' +
    '</div>';

  // 2. GRAFIK BAR KIRI: PER MITRA KONVEKSI (JIKA >1 MITRA) ATAU TREN SETORAN HARIAN (JIKA 1 MITRA)
  var palette = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  var showDailyMode = (selectedKonv !== 'all' || konvArr.length <= 1);
  var leftTitle = showDailyMode
    ? ('📅 Setoran Harian ' + (selectedKonv !== 'all' ? ('— ' + escExcelHtml_(selectedKonv)) : (topKonv ? ('— ' + escExcelHtml_(topKonv.nama)) : '')))
    : '📊 Beban & Tagihan per Mitra Konveksi';
  var leftHint = showDailyMode ? 'Urut Tanggal Surat Jalan' : 'Klik bar untuk filter mitra';

  var barItems = [];
  if (showDailyMode) {
    barItems = Object.keys(dateMap).sort().slice(-10).map(function(k, i) {
      var d = dateMap[k];
      return {
        key: d.iso,
        label: d.label,
        val: isRp ? d.rp : d.pcs,
        pcs: d.pcs,
        rp: d.rp,
        color: '#6366f1',
        clickable: false,
        title: d.iso + ': ' + d.pcs + ' PCS • Rp ' + d.rp.toLocaleString('id-ID')
      };
    });
  } else {
    barItems = konvArr.slice(0, 8).map(function(c, i) {
      return {
        key: c.nama,
        label: c.nama.length > 12 ? (c.nama.slice(0, 11) + '…') : c.nama,
        val: isRp ? c.rp : c.pcs,
        pcs: c.pcs,
        rp: c.rp,
        color: palette[i % palette.length],
        clickable: true,
        title: c.nama + ': ' + c.pcs + ' PCS (' + c.sjCount + ' SJ) • Rp ' + c.rp.toLocaleString('id-ID')
      };
    });
  }

  var leftChartHtml = '';
  if (barItems.length === 0) {
    leftChartHtml = '<p style="color:var(--text-muted);font-size:12px;text-align:center;padding:48px 0;">Belum ada data grafik.</p>';
  } else {
    var w = 480, h = 182, padL = 16, padR = 16, padT = 26, padB = 30;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    var maxBarVal = 1;
    barItems.forEach(function(it) { if (it.val > maxBarVal) maxBarVal = it.val; });

    var slotW = plotW / barItems.length;
    var barW = Math.min(46, Math.max(18, slotW * 0.56));
    var barsSvg = barItems.map(function(it, i) {
      var cx = padL + i * slotW + slotW / 2;
      var x = cx - barW / 2;
      var barH = maxBarVal > 0 ? Math.max(it.val > 0 ? 6 : 2, (it.val / maxBarVal) * plotH) : 2;
      var y = padT + plotH - barH;
      var valText = isRp ? formatCompactRp_(it.rp) : (it.pcs + ' PCS');
      var clickAttr = it.clickable ? (' style="cursor:pointer;" onclick="filterRekapByKonveksi(\'' + it.key.replace(/'/g, "\\'") + '\')"') : '';
      return '<g' + clickAttr + '>' +
        '<title>' + escExcelHtml_(it.title) + '</title>' +
        '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + barH.toFixed(1) + '" rx="5" fill="' + it.color + '" opacity="' + (it.val > 0 ? '0.92' : '0.35') + '"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + Math.max(12, y - 6).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#334155">' + escExcelHtml_(valText) + '</text>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#475569">' + escExcelHtml_(it.label) + '</text>' +
      '</g>';
    }).join('');

    leftChartHtml =
      '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;height:auto;display:block;">' +
        '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#e2e8f0" stroke-width="1.2"/>' +
        barsSvg +
      '</svg>' +
      '<div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-top:6px;flex-wrap:wrap;gap:6px;">' +
        '<span>' + escExcelHtml_(leftHint) + '</span>' +
        '<span>Online: <strong>' + onlinePcs + ' PCS</strong> • Offline: <strong>' + offlinePcs + ' PCS</strong></span>' +
      '</div>';
  }

  // 3. GRAFIK BAR KANAN: PERINGKAT MODEL TERBANYAK (HORIZONTAL PROGRESS BAR)
  var sortedModels = groupedLines.slice().sort(function(a, b) {
    return isRp ? (b.subtotal - a.subtotal || b.jmlKembali - a.jmlKembali) : (b.jmlKembali - a.jmlKembali || b.subtotal - a.subtotal);
  });
  var topModels = sortedModels.slice(0, 12);
  var maxModelMetric = 1;
  topModels.forEach(function(m) {
    var mv = isRp ? m.subtotal : m.jmlKembali;
    if (mv > maxModelMetric) maxModelMetric = mv;
  });

  var modelBarsHtml = topModels.map(function(m) {
    var mv = isRp ? m.subtotal : m.jmlKembali;
    var barPct = maxModelMetric > 0 ? Math.min(100, Math.round((mv / maxModelMetric) * 100)) : 0;
    if (mv > 0 && barPct < 4) barPct = 4;
    var sharePct = totalPcs > 0 ? Math.round((m.jmlKembali / totalPcs) * 100) : 0;
    var noTarif = (parseFloat(m.tarifPcs) || 0) <= 0;
    var barFill = noTarif ? 'linear-gradient(90deg,#f59e0b,#ef4444)' : 'linear-gradient(90deg,#6366f1,#8b5cf6)';
    return '<div style="margin-bottom:10px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;font-size:12px;margin-bottom:4px;gap:8px;">' +
        '<div style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
          '<strong>' + escExcelHtml_(m.namaModel) + '</strong>' +
          (selectedKonv === 'all' && konvArr.length > 1 ? ' <small style="color:var(--text-muted);">(' + escExcelHtml_(m.namaKonveksi) + ')</small>' : '') +
        '</div>' +
        '<span style="font-size:11px;white-space:nowrap;flex-shrink:0;">' +
          '<strong style="color:#4f46e5;">' + m.jmlKembali + ' PCS</strong> (' + sharePct + '%) • ' +
          (noTarif ? '<span style="color:#dc2626;font-weight:700;">Tarif Rp 0</span>' : ('<strong>Rp ' + m.subtotal.toLocaleString('id-ID') + '</strong>')) +
        '</span>' +
      '</div>' +
      '<div style="height:8px;background:#f1f5f9;border-radius:999px;overflow:hidden;">' +
        '<div style="width:' + barPct + '%;height:100%;background:' + barFill + ';border-radius:999px;transition:width 0.25s ease;"></div>' +
      '</div>' +
    '</div>';
  }).join('');

  var chartsHtml =
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-bottom:16px;">' +
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;flex-wrap:wrap;">' +
          '<h4 style="margin:0;font-size:14px;">' + leftTitle + '</h4>' +
          '<div style="display:flex;gap:4px;">' +
            '<button type="button" class="btn btn-sm ' + (!isRp ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;padding:3px 9px;" onclick="switchRekapChartMetric(\'pcs\')">Jumlah PCS</button>' +
            '<button type="button" class="btn btn-sm ' + (isRp ? 'btn-primary' : 'btn-secondary') + '" style="font-size:11px;padding:3px 9px;" onclick="switchRekapChartMetric(\'rp\')">Tagihan (Rp)</button>' +
          '</div>' +
        '</div>' +
        leftChartHtml +
      '</div>' +
      '<div class="content-card" style="padding:16px;">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;gap:8px;">' +
          '<h4 style="margin:0;font-size:14px;">🏆 Peringkat Model Terbanyak</h4>' +
          '<span style="font-size:11px;color:var(--text-muted);">Top ' + topModels.length + ' dari ' + groupedLines.length + ' Model</span>' +
        '</div>' +
        '<div style="max-height:205px;overflow-y:auto;padding-right:4px;">' + modelBarsHtml + '</div>' +
      '</div>' +
    '</div>';

  dashBox.innerHTML = kpiHtml + chartsHtml;
}

function buildGroupedRekapJahitLines_(rekapLines) {
  var gMap = {};
  var grouped = [];

  (rekapLines || []).forEach(function(rl) {
    var konvName = String(rl.namaKonveksi || '-').trim() || '-';
    var modelName = String(rl.namaModel || 'Model Jersey').trim() || 'Model Jersey';
    var key = konvName.toLowerCase() + '||' + modelName.toLowerCase();

    if (!gMap[key]) {
      gMap[key] = {
        groupKey: key,
        namaKonveksi: konvName,
        namaModel: modelName,
        jmlKembali: 0,
        tarifPcs: 0,
        subtotal: 0,
        isLunas: true,
        mixedTarif: false,
        _tarifSet: {},
        _invSet: {},
        invoiceNos: [],
        _sjMap: {},
        sjDetails: [],
        minTanggal: '',
        maxTanggal: '',
        rawLines: []
      };
      grouped.push(gMap[key]);
    }

    var grp = gMap[key];
    var qty = parseInt(rl.jmlKembali, 10) || 0;
    var tarif = parseFloat(rl.tarifPcs) || 0;
    grp.rawLines.push(rl);
    grp.jmlKembali += qty;
    if (!rl.isLunas) grp.isLunas = false;
    if (rl.invoiceNo && !grp._invSet[rl.invoiceNo]) {
      grp._invSet[rl.invoiceNo] = true;
      grp.invoiceNos.push(rl.invoiceNo);
    }
    if (tarif > 0 && grp.tarifPcs <= 0) grp.tarifPcs = tarif;
    grp._tarifSet[String(tarif)] = true;

    var tgl = String(rl.tanggal || '').trim();
    if (tgl) {
      if (!grp.minTanggal || tgl < grp.minTanggal) grp.minTanggal = tgl;
      if (!grp.maxTanggal || tgl > grp.maxTanggal) grp.maxTanggal = tgl;
    }

    var sjNo = String(rl.noSuratJalan || '-').trim();
    if (!grp._sjMap[sjNo]) {
      grp._sjMap[sjNo] = {
        noSuratJalan: sjNo,
        tanggal: tgl || '-',
        tipeOrder: rl.tipeOrder || 'Online',
        sesiKirim: rl.sesiKirim || '',
        jmlKembali: 0,
        tarifPcs: tarif,
        isLunas: !!rl.isLunas,
        invoiceNo: rl.invoiceNo || ''
      };
      grp.sjDetails.push(grp._sjMap[sjNo]);
    }
    grp._sjMap[sjNo].jmlKembali += qty;
  });

  grouped.forEach(function(grp) {
    var tarifKeys = Object.keys(grp._tarifSet);
    if (!grp.isLunas) {
      // Pada tagihan berjalan, seragamkan tarif per model agar akumulasi qty x tarif konsisten
      grp.rawLines.forEach(function(raw) {
        if (!raw.isLunas) raw.tarifPcs = grp.tarifPcs;
      });
      grp.subtotal = grp.jmlKembali * grp.tarifPcs;
      grp.mixedTarif = false;
    } else {
      grp.mixedTarif = tarifKeys.length > 1;
      var exactSub = 0;
      grp.rawLines.forEach(function(raw) {
        exactSub += (parseInt(raw.jmlKembali, 10) || 0) * (parseFloat(raw.tarifPcs) || 0);
      });
      grp.subtotal = exactSub;
      if (!grp.mixedTarif && tarifKeys.length === 1) {
        grp.tarifPcs = parseFloat(tarifKeys[0]) || 0;
      } else if (grp.jmlKembali > 0) {
        grp.tarifPcs = Math.round(exactSub / grp.jmlKembali);
      }
    }
    delete grp._tarifSet;
    delete grp._invSet;
    delete grp._sjMap;
  });

  grouped.sort(function(a, b) {
    var kCmp = a.namaKonveksi.localeCompare(b.namaKonveksi, 'id');
    if (kCmp !== 0) return kCmp;
    return a.namaModel.localeCompare(b.namaModel, 'id');
  });

  return grouped;
}

function computeRekapInvoiceSabtu(keepPage) {
  var box = document.getElementById('invRekapTableBox');
  if (!box || !window.cachedSJData) return;
  if (!keepPage) window.sjRekapPageState.page = 1;

  var konv = document.getElementById('invFilterKonveksi').value;
  var stat = document.getElementById('invFilterStatus').value;
  var periodeEl = document.getElementById('invFilterPeriode');
  var periode = periodeEl ? periodeEl.value : 'all';
  var searchEl = document.getElementById('invSearchInput');
  var query = searchEl ? String(searchEl.value || '').trim().toLowerCase() : '';
  var list = window.cachedSJData.suratJalanList || [];

  var rekapLines = [];
  list.forEach(function(sj) {
    if (konv !== 'all' && sj.namaKonveksi !== konv) return;
    if (!matchesRekapPeriode_(sj.tanggal, periode)) return;
    sj.lines.forEach(function(ln) {
      if (ln.jmlKembali <= 0) return; // Hanya tagihkan baju yg sudah diterima Packing!
      if (stat === 'unpaid' && ln.isLunas) return;
      if (stat === 'paid' && !ln.isLunas) return;
      if (query) {
        var hay = (String(sj.namaKonveksi || '') + ' ' + String(ln.namaModel || '') + ' ' + String(sj.noSuratJalan || '')).toLowerCase();
        if (hay.indexOf(query) === -1) return;
      }
      rekapLines.push({
        kirimId: ln.kirimId,
        noSuratJalan: sj.noSuratJalan,
        isTambahanSore: !!sj.isTambahanSore,
        sesiKirim: resolveSjSesiKey_(sj),
        tanggal: sj.tanggal,
        namaKonveksi: sj.namaKonveksi,
        tipeOrder: ln.tipeOrder || 'Online',
        namaModel: ln.namaModel,
        jmlKembali: ln.jmlKembali,
        tarifPcs: ln.tarifPcs || 0,
        isLunas: ln.isLunas,
        invoiceNo: ln.invoiceNo
      });
    });
  });

  window.currentRekapInvoiceLines = rekapLines;
  var groupedLines = buildGroupedRekapJahitLines_(rekapLines);
  window.currentRekapGroupedLines = groupedLines;

  renderRekapJahitDashboard_(groupedLines);

  if (groupedLines.length === 0) {
    box.innerHTML = '<p style="text-align:center;color:var(--text-muted);padding:32px;">Tidak ada tagihan jasa jahit untuk filter ini (Pastikan Packing sudah klik Cek & Terima Jahitan).</p>';
    return;
  }

  window.sjRekapCheckedMap = window.sjRekapCheckedMap || {};
  var grandTotal = 0;
  var totalPcs = 0;
  var pricedCountAll = 0;
  var unpricedCountAll = 0;
  groupedLines.forEach(function(grp) {
    grandTotal += grp.subtotal;
    totalPcs += grp.jmlKembali;
    if ((parseFloat(grp.tarifPcs) || 0) > 0) pricedCountAll++;
    else unpricedCountAll++;
  });

  var rSlice = getClientPageSlice(groupedLines, window.sjRekapPageState);
  var html =
    '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;padding:9px 14px;background:#eef2ff;border:1px solid #c7d2fe;border-radius:10px;">' +
      '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
        '<label style="display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;cursor:pointer;margin:0;color:#3730a3;">' +
          '<input type="checkbox" id="sjRekapChkAllTop" onchange="toggleAllRekapRows(this.checked)" style="width:17px;height:17px;cursor:pointer;">' +
          '<span>Centang Semua (' + groupedLines.length + ' Model)</span>' +
        '</label>' +
        (unpricedCountAll > 0 && pricedCountAll > 0
          ? '<button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;padding:3px 9px;" onclick="selectValidRekapRows()">☑️ Pilih Bertarif Saja (' + pricedCountAll + ')</button>'
          : '') +
      '</div>' +
      '<div id="rekBulkSummary" style="font-size:12px;font-weight:700;color:#312e81;">Terpilih: 0 Model (0 PCS) • Rp 0</div>' +
    '</div>' +
    '<div class="table-responsive"><table class="data-table" style="font-size:12px;"><thead><tr>' +
    '<th style="width:36px;text-align:center;"><input type="checkbox" id="sjRekapChkAll" onchange="toggleAllRekapRows(this.checked)" style="width:16px;height:16px;cursor:pointer;" title="Centang / Lepas Semua Model"></th>' +
    '<th style="width:42px;text-align:center;">No</th>' +
    '<th>Mitra Konveksi</th>' +
    '<th>Model Jersey (Akumulasi)</th>' +
    '<th style="text-align:center;">Total PCS</th>' +
    '<th>Tarif / PCS (Rp)</th>' +
    '<th style="text-align:right;">Subtotal</th>' +
    '</tr></thead><tbody>';

  rSlice.pageItems.forEach(function(grp, localIdx) {
    var idx = rSlice.startIdx + localIdx;
    var isChecked = !!window.sjRekapCheckedMap[grp.groupKey];
    var dateRange = (grp.minTanggal && grp.maxTanggal)
      ? (grp.minTanggal === grp.maxTanggal ? grp.minTanggal : (grp.minTanggal + ' s/d ' + grp.maxTanggal))
      : '-';
    var sjCount = grp.sjDetails.length;
    var tarifCell = grp.isLunas
      ? ('Rp ' + grp.tarifPcs.toLocaleString('id-ID') + (grp.mixedTarif ? ' <small style="color:var(--text-muted);">(rata-rata)</small>' : ''))
      : '<input type="number" class="input-control" style="width:110px;padding:4px 8px;font-size:12px;font-weight:700;" value="' + grp.tarifPcs + '" min="0" oninput="updateRekapTarif(' + idx + ', this.value)">';

    html += '<tr>' +
      '<td style="text-align:center;"><input type="checkbox" class="sj-rek-chk" data-idx="' + idx + '" data-key="' + escExcelHtml_(grp.groupKey) + '" ' + (isChecked ? 'checked ' : '') + 'onchange="toggleRekapRowCheck(' + idx + ', this.checked)" style="width:16px;height:16px;cursor:pointer;"></td>' +
      '<td style="text-align:center;color:var(--text-muted);font-weight:700;">' + (idx + 1) + '</td>' +
      '<td><strong>' + escExcelHtml_(grp.namaKonveksi) + '</strong>' +
        (grp.isLunas && grp.invoiceNos.length > 0 ? '<br><small style="color:#16a34a;font-weight:700;">✓ ' + escExcelHtml_(grp.invoiceNos.join(', ')) + '</small>' : '') +
      '</td>' +
      '<td>' +
        '<div style="font-weight:800;color:var(--text-main);">' + escExcelHtml_(grp.namaModel) + '</div>' +
        '<div style="font-size:11px;color:var(--text-muted);margin-top:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
          '<span>Dari <strong>' + sjCount + ' Surat Jalan</strong> • ' + escExcelHtml_(dateRange) + '</span>' +
          '<button type="button" onclick="openRekapGroupDetailModal(' + idx + ')" style="background:#eef2ff;color:#4f46e5;border:1px solid #c7d2fe;border-radius:999px;padding:1px 8px;font-size:10.5px;font-weight:700;cursor:pointer;">Rincian SJ</button>' +
        '</div>' +
      '</td>' +
      '<td style="text-align:center;"><strong>' + grp.jmlKembali + ' PCS</strong></td>' +
      '<td>' + tarifCell + '</td>' +
      '<td id="rekSub_' + idx + '" style="text-align:right;"><strong>Rp ' + grp.subtotal.toLocaleString('id-ID') + '</strong></td>' +
    '</tr>';
  });

  html += '</tbody><tfoot><tr style="background:#f8fafc;font-size:14px;">' +
    '<th colspan="4" style="text-align:right;">TOTAL REKAP JASA JAHIT MINGGUAN (' + groupedLines.length + ' Model):</th>' +
    '<th style="text-align:center;">' + totalPcs + ' PCS</th>' +
    '<th></th>' +
    '<th id="rekGrandTotal" style="text-align:right;color:var(--primary);">Rp ' + grandTotal.toLocaleString('id-ID') + '</th>' +
  '</tr></tfoot></table></div>' +
  buildArteesPaginationHtml({
    key: 'sjRekapInvoice',
    page: rSlice.page,
    pageSize: rSlice.pageSize,
    totalItems: rSlice.totalItems,
    totalPages: rSlice.totalPages,
    onChange: function(p, sz) {
      window.sjRekapPageState.page = p;
      window.sjRekapPageState.pageSize = sz;
      computeRekapInvoiceSabtu(true);
    }
  });

  box.innerHTML = html;
  syncRekapSelectAllState_();
}

function toggleRekapRowCheck(idx, checked) {
  var grp = (window.currentRekapGroupedLines || [])[idx];
  if (!grp) return;
  window.sjRekapCheckedMap = window.sjRekapCheckedMap || {};
  if (checked) window.sjRekapCheckedMap[grp.groupKey] = true;
  else delete window.sjRekapCheckedMap[grp.groupKey];
  syncRekapSelectAllState_();
}

function toggleAllRekapRows(checked) {
  var grouped = window.currentRekapGroupedLines || [];
  window.sjRekapCheckedMap = window.sjRekapCheckedMap || {};
  grouped.forEach(function(g) {
    if (checked) window.sjRekapCheckedMap[g.groupKey] = true;
    else delete window.sjRekapCheckedMap[g.groupKey];
  });
  var chks = document.querySelectorAll('.sj-rek-chk');
  for (var i = 0; i < chks.length; i++) chks[i].checked = !!checked;
  syncRekapSelectAllState_();
}

function selectValidRekapRows() {
  var grouped = window.currentRekapGroupedLines || [];
  window.sjRekapCheckedMap = {};
  grouped.forEach(function(g) {
    if ((parseFloat(g.tarifPcs) || 0) > 0) window.sjRekapCheckedMap[g.groupKey] = true;
  });
  var chks = document.querySelectorAll('.sj-rek-chk');
  for (var i = 0; i < chks.length; i++) {
    var k = chks[i].getAttribute('data-key');
    chks[i].checked = !!(k && window.sjRekapCheckedMap[k]);
  }
  syncRekapSelectAllState_();
}

function syncRekapSelectAllState_() {
  var grouped = window.currentRekapGroupedLines || [];
  var map = window.sjRekapCheckedMap || {};
  var selModels = 0;
  var selPcs = 0;
  var selRp = 0;

  grouped.forEach(function(g) {
    if (map[g.groupKey]) {
      selModels++;
      selPcs += g.jmlKembali;
      selRp += g.subtotal;
    }
  });

  ['sjRekapChkAll', 'sjRekapChkAllTop'].forEach(function(elId) {
    var m = document.getElementById(elId);
    if (!m) return;
    m.disabled = grouped.length === 0;
    m.checked = (grouped.length > 0 && selModels === grouped.length);
    m.indeterminate = (selModels > 0 && selModels < grouped.length);
  });

  var sumEl = document.getElementById('rekBulkSummary');
  if (sumEl) {
    sumEl.innerHTML = 'Terpilih: <strong>' + selModels + ' Model (' + selPcs + ' PCS)</strong> • Nominal Terpilih: <strong style="color:#4f46e5;">Rp ' + selRp.toLocaleString('id-ID') + '</strong>';
  }
}

function openRekapGroupDetailModal(groupIdx) {
  var grp = (window.currentRekapGroupedLines || [])[groupIdx];
  if (!grp) return;
  var rowsHtml = (grp.sjDetails || []).map(function(d, i) {
    var rLbl = getSjSesiLabel_(d.sesiKirim);
    return '<tr>' +
      '<td style="text-align:center;">' + (i + 1) + '</td>' +
      '<td><strong>' + escExcelHtml_(d.noSuratJalan) + '</strong>' + (rLbl ? ' <small style="color:var(--text-muted);">(' + escExcelHtml_(rLbl) + ')</small>' : '') + '</td>' +
      '<td>' + escExcelHtml_(d.tanggal) + '</td>' +
      '<td>Order ' + escExcelHtml_(d.tipeOrder) + '</td>' +
      '<td style="text-align:center;"><strong>' + d.jmlKembali + ' PCS</strong></td>' +
    '</tr>';
  }).join('');

  openModal(
    '<div class="modal-card" style="max-width:680px;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">📋 Rincian Surat Jalan: ' + escExcelHtml_(grp.namaModel) + '</h3>' +
          '<small style="color:var(--text-muted);">Mitra Konveksi: <strong>' + escExcelHtml_(grp.namaKonveksi) + '</strong> • Total Akumulasi: <strong>' + grp.jmlKembali + ' PCS</strong></small>' +
        '</div>' +
        '<button type="button" class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div class="table-responsive"><table class="data-table" style="font-size:12px;">' +
          '<thead><tr><th style="width:40px;text-align:center;">No</th><th>No. Surat Jalan</th><th>Tanggal</th><th>Tipe</th><th style="text-align:center;">PCS Selesai</th></tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table></div>' +
      '</div>' +
    '</div>'
  );
}

function updateRekapTarif(idx, val) {
  var grp = (window.currentRekapGroupedLines || [])[idx];
  if (!grp) return;
  var parsed = parseFloat(val) || 0;
  grp.tarifPcs = parsed;
  grp.subtotal = grp.jmlKembali * parsed;
  var updatedKirimIds = {};
  (grp.rawLines || []).forEach(function(raw) {
    if (!raw.isLunas) {
      raw.tarifPcs = parsed;
      if (raw.kirimId) updatedKirimIds[raw.kirimId] = true;
    }
  });
  // Persist edited tarif into cachedSJData so pagination/search/filter changes preserve unsaved edits
  ((window.cachedSJData && window.cachedSJData.suratJalanList) || []).forEach(function(sj) {
    (sj.lines || []).forEach(function(ln) {
      if (!ln.isLunas && updatedKirimIds[ln.kirimId]) ln.tarifPcs = parsed;
    });
  });

  var subEl = document.getElementById('rekSub_' + idx);
  if (subEl) subEl.innerHTML = '<strong>Rp ' + grp.subtotal.toLocaleString('id-ID') + '</strong>';
  var grand = 0;
  (window.currentRekapGroupedLines || []).forEach(function(g) { grand += g.subtotal; });
  var gEl = document.getElementById('rekGrandTotal');
  if (gEl) gEl.innerText = 'Rp ' + grand.toLocaleString('id-ID');

  renderRekapJahitDashboard_(window.currentRekapGroupedLines);
  syncRekapSelectAllState_();
}

function handleBayarInvoiceSabtu() {
  var allGrouped = window.currentRekapGroupedLines || [];
  var checkedMap = window.sjRekapCheckedMap || {};
  var selectedGroups = allGrouped.filter(function(g) { return !g.isLunas && !!checkedMap[g.groupKey]; });

  if (selectedGroups.length === 0) {
    showToast('Centang minimal 1 model yang akan dibayar (atau klik Centang Semua di header tabel).', 'error');
    return;
  }

  var zeroPriceGroups = selectedGroups.filter(function(g) { return (parseFloat(g.tarifPcs) || 0) <= 0; });
  if (zeroPriceGroups.length > 0) {
    showToast('Ada ' + zeroPriceGroups.length + ' model tercentang yang tarifnya masih Rp 0. Isi tarifnya atau lepas centangnya dulu.', 'error');
    return;
  }

  var lines = [];
  var konvSet = {};
  var grand = 0;
  var totPcs = 0;

  selectedGroups.forEach(function(g) {
    if (g.namaKonveksi) konvSet[g.namaKonveksi] = true;
    (g.rawLines || []).forEach(function(raw) {
      if (raw.isLunas) return;
      lines.push(raw);
      var q = parseInt(raw.jmlKembali, 10) || 0;
      totPcs += q;
      grand += (q * (parseFloat(raw.tarifPcs) || 0));
    });
  });

  if (lines.length === 0 || grand <= 0) {
    showToast('Nominal pembayaran harus lebih besar dari Rp 0.', 'error');
    return;
  }

  var konvKeys = Object.keys(konvSet);
  var konvLabel = konvKeys.length === 1 ? konvKeys[0] : (document.getElementById('invFilterKonveksi').value === 'all' ? 'Semua Mitra' : document.getElementById('invFilterKonveksi').value);
  if (!confirm('Konfirmasi pembayaran jasa jahit (' + selectedGroups.length + ' model terpilih / ' + totPcs + ' PCS) sebesar Rp ' + grand.toLocaleString('id-ID') + '?\nSemua Surat Jalan terkait akan ditandai LUNAS dan dicatat otomatis sebagai Pengeluaran Kas!')) return;

  var btn = document.getElementById('btnBayarInvoiceSabtu');
  callBackend('apiBayarInvoiceJahit', { namaKonveksi: konvLabel, periodeLabel: 'Rekap Sabtu', lines: lines }, btn).then(function(res) {
    window.sjRekapCheckedMap = {};
    showToast(res.message, 'success');
    loadSuratJalanView(document.getElementById('viewContainer'));
  });
}

function printInvoiceJahitSabtu() {
  var allGrouped = window.currentRekapGroupedLines || [];
  if (allGrouped.length === 0) { showToast('Tidak ada data invoice untuk dicetak.', 'error'); return; }

  var checkedMap = window.sjRekapCheckedMap || {};
  var grouped = allGrouped.filter(function(g) { return !!checkedMap[g.groupKey]; });
  if (grouped.length === 0) {
    showToast('Centang minimal 1 model yang akan dicetak (atau klik Centang Semua di header tabel).', 'error');
    return;
  }

  var konvEl = document.getElementById('invFilterKonveksi');
  var statEl = document.getElementById('invFilterStatus');
  var konv = konvEl ? konvEl.value : 'all';
  var stat = statEl ? statEl.value : 'unpaid';

  var grand = 0;
  var totPcs = 0;
  var uniqueSj = {};
  var invNoSet = {};
  var selectedKonvSet = {};
  var minDate = '';
  var maxDate = '';

  grouped.forEach(function(g) {
    grand += g.subtotal;
    totPcs += g.jmlKembali;
    if (g.namaKonveksi) selectedKonvSet[g.namaKonveksi] = true;
    (g.sjDetails || []).forEach(function(d) { uniqueSj[d.noSuratJalan] = true; });
    (g.invoiceNos || []).forEach(function(no) { if (no) invNoSet[no] = true; });
    if (g.minTanggal && (!minDate || g.minTanggal < minDate)) minDate = g.minTanggal;
    if (g.maxTanggal && (!maxDate || g.maxTanggal > maxDate)) maxDate = g.maxTanggal;
  });

  var sjTotalCount = Object.keys(uniqueSj).length;
  var invNoList = Object.keys(invNoSet);
  var selKonvKeys = Object.keys(selectedKonvSet);
  var nowWib = new Date();
  var yyyy = nowWib.getFullYear();
  var mm = String(nowWib.getMonth() + 1).padStart(2, '0');
  var dd = String(nowWib.getDate()).padStart(2, '0');
  var docCode = (stat === 'paid' && invNoList.length === 1) ? invNoList[0] : ('JHT-' + yyyy + mm + dd);
  var todayLabel = yyyy + '-' + mm + '-' + dd;
  var periodeRange = (minDate && maxDate) ? (minDate === maxDate ? minDate : (minDate + ' s/d ' + maxDate)) : todayLabel;
  var isLunasAll = (stat === 'paid') || grouped.every(function(g) { return g.isLunas; });
  var konvDisplay = selKonvKeys.length === 1 ? selKonvKeys[0] : ((konv === 'all') ? 'Semua Mitra Konveksi' : konv);
  var bp = getBusinessProfileConfig_();
  var sigImgHtml = window.cachedSignatureUrl
    ? '<div style="height:54px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;"><img src="' + escExcelHtml_(window.cachedSignatureUrl) + '" style="max-height:50px;max-width:155px;object-fit:contain;"></div>'
    : '<div style="height:42px;"></div>';

  var invHtml =
    '<div id="jahitInvoicePrintArea" style="font-family:\'Inter\',Arial,sans-serif;color:#1e293b;background:#ffffff;position:relative;overflow:hidden;min-height:920px;display:flex;flex-direction:column;justify-content:space-between;font-size:12px;">' +

      // TOP NAVY WAVE HEADER + CONTENT (SERAGAM DENGAN INVOICE PELANGGAN)
      '<div>' +
        '<div style="position:relative;background:#073042;color:#ffffff;padding:28px 34px 48px;overflow:hidden;">' +
          '<div style="display:flex;justify-content:space-between;align-items:flex-start;position:relative;z-index:2;">' +
            '<div>' +
              '<div style="font-size:20px;font-weight:900;letter-spacing:0.6px;color:#ffffff;">' + escExcelHtml_(bp.namaUsaha) + '</div>' +
              '<div style="font-size:12px;color:#cbd5e1;margin-top:2px;">' + escExcelHtml_(bp.tagline) + '</div>' +
              '<div style="margin-top:14px;font-size:12px;line-height:1.65;color:#e2e8f0;">' +
                '<div><span style="display:inline-block;width:62px;color:#94a3b8;">Invoice</span>: <strong style="color:#fff;">#' + escExcelHtml_(docCode) + '</strong></div>' +
                '<div><span style="display:inline-block;width:62px;color:#94a3b8;">Date</span>: ' + escExcelHtml_(todayLabel) + '</div>' +
              '</div>' +
            '</div>' +
            '<div style="text-align:right;">' +
              '<div style="font-size:36px;font-weight:900;letter-spacing:2px;color:#ffffff;line-height:1;">INVOICE</div>' +
              '<div style="display:inline-block;margin-top:10px;padding:4px 12px;border-radius:20px;font-size:11px;font-weight:800;' + (isLunasAll ? 'background:#10b981;color:#fff;' : 'background:#ef4444;color:#fff;') + '">' +
                (isLunasAll ? '✓ LUNAS / PAID' : 'BELUM DIBAYAR') +
              '</div>' +
            '</div>' +
          '</div>' +
          '<svg viewBox="0 0 1200 120" preserveAspectRatio="none" style="position:absolute;bottom:-1px;left:0;width:100%;height:56px;display:block;">' +
            '<path d="M0,24 C220,110 460,5 760,42 C960,68 1100,98 1200,72 L1200,120 L0,120 Z" fill="#ffffff"></path>' +
          '</svg>' +
        '</div>' +

        // PENERBIT / METODE PEMBAYARAN (KIRI) & MITRA KONVEKSI (KANAN)
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:10px 34px 22px;">' +
          '<div>' +
            '<div style="font-size:13px;font-weight:800;color:#073042;margin-bottom:6px;">Payment Info:</div>' +
            '<div style="font-size:11px;line-height:1.7;color:#475569;">' +
              '<div><span style="display:inline-block;width:82px;color:#64748b;">Penerbit</span>: <strong style="color:#0f172a;">' + escExcelHtml_(bp.namaUsaha) + '</strong></div>' +
              '<div><span style="display:inline-block;width:82px;color:#64748b;">Kategori</span>: <strong style="color:#0f172a;">Jasa Jahit Mingguan (Sabtu)</strong></div>' +
              '<div><span style="display:inline-block;width:82px;color:#64748b;">Metode</span>: <strong style="color:#0f172a;">Transfer / Tunai (Kas ARTEES)</strong></div>' +
            '</div>' +
          '</div>' +
          '<div>' +
            '<div style="font-size:13px;font-weight:800;color:#073042;margin-bottom:4px;">Mitra Konveksi:</div>' +
            '<div style="font-size:15px;font-weight:800;color:#0f172a;">' + escExcelHtml_(konvDisplay) + '</div>' +
            '<div style="font-size:11px;color:#475569;margin-top:4px;line-height:1.6;">' +
              'Periode SJ: <strong>' + escExcelHtml_(periodeRange) + '</strong><br>' +
              'Akumulasi: <strong>' + grouped.length + ' Model</strong> • <strong>' + sjTotalCount + ' Surat Jalan</strong> • Total: <strong>' + totPcs + ' PCS</strong>' +
            '</div>' +
          '</div>' +
        '</div>' +

        // ZEBRA TABLE
        '<div style="padding:0 34px;">' +
          '<table style="width:100%;border-collapse:collapse;font-size:11.5px;">' +
            '<thead>' +
              '<tr style="background:#073042;color:#ffffff;">' +
                '<th style="padding:10px 10px;text-align:center;width:44px;font-weight:700;">SL.</th>' +
                '<th style="padding:10px 12px;text-align:left;font-weight:700;">Model Jersey</th>' +
                '<th style="padding:10px 12px;text-align:right;width:115px;font-weight:700;">Tarif / PCS</th>' +
                '<th style="padding:10px 10px;text-align:center;width:70px;font-weight:700;">Qty</th>' +
                '<th style="padding:10px 12px;text-align:right;width:125px;font-weight:700;">Subtotal</th>' +
              '</tr>' +
            '</thead>' +
            '<tbody>' +
              grouped.map(function(g, idx) {
                var bg = (idx % 2 === 0) ? '#ffffff' : '#f1f5f9';
                var sl = (idx + 1 < 10 ? '0' : '') + (idx + 1) + '.';
                var subMeta = (konv === 'all' ? ('Mitra: ' + g.namaKonveksi + ' • ') : '') + 'Akumulasi ' + g.sjDetails.length + ' Surat Jalan';
                return '<tr style="background:' + bg + ';border-bottom:1px solid #e2e8f0;">' +
                  '<td style="padding:10px;text-align:center;font-weight:700;color:#475569;">' + sl + '</td>' +
                  '<td style="padding:10px 12px;">' +
                    '<div style="font-weight:800;color:#0f172a;">' + escExcelHtml_(g.namaModel) + '</div>' +
                    '<div style="font-size:10.5px;color:#64748b;margin-top:2px;">' + escExcelHtml_(subMeta) + '</div>' +
                  '</td>' +
                  '<td style="padding:10px 12px;text-align:right;">Rp ' + g.tarifPcs.toLocaleString('id-ID') + (g.mixedTarif ? '*' : '') + '</td>' +
                  '<td style="padding:10px 10px;text-align:center;font-weight:700;">' + g.jmlKembali + ' PCS</td>' +
                  '<td style="padding:10px 12px;text-align:right;font-weight:800;color:#0f172a;">Rp ' + g.subtotal.toLocaleString('id-ID') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      // BOTTOM SECTION: LEFT NAVY CURVED BOX + RIGHT SUMMARY & SIGNATURE
      '<div style="display:grid;grid-template-columns:1.15fr 0.85fr;align-items:end;margin-top:28px;">' +
        '<div style="position:relative;background:#073042;color:#ffffff;padding:34px 28px 24px 34px;border-top-right-radius:110px;">' +
          '<div style="font-size:10.5px;line-height:1.65;color:#e2e8f0;margin-bottom:14px;">' +
            '<div><strong style="display:inline-block;width:62px;color:#fff;">WhatsApp</strong>: ' + escExcelHtml_(bp.whatsapp) + '</div>' +
            '<div><strong style="display:inline-block;width:62px;color:#fff;">Address</strong>: ' + escExcelHtml_(bp.alamat) + '</div>' +
          '</div>' +
          '<div style="font-size:12px;font-weight:800;color:#ffffff;margin-bottom:4px;">Terms &amp; Conditions</div>' +
          '<div style="font-size:10px;line-height:1.5;color:#cbd5e1;">' +
            escExcelHtml_(bp.termsJahit) +
          '</div>' +
        '</div>' +

        '<div style="padding:0 34px 24px 20px;">' +
          '<table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:26px;">' +
            '<tr style="background:#f1f5f9;">' +
              '<td style="padding:7px 12px;font-weight:700;color:#334155;">Total Model</td>' +
              '<td style="padding:7px 6px;width:12px;">:</td>' +
              '<td style="padding:7px 12px;text-align:right;font-weight:700;">' + grouped.length + ' Model</td>' +
            '</tr>' +
            '<tr style="background:#ffffff;">' +
              '<td style="padding:7px 12px;font-weight:700;color:#334155;">Total Qty</td>' +
              '<td style="padding:7px 6px;">:</td>' +
              '<td style="padding:7px 12px;text-align:right;font-weight:700;">' + totPcs + ' PCS</td>' +
            '</tr>' +
            '<tr style="background:#073042;color:#ffffff;">' +
              '<td style="padding:9px 12px;font-weight:800;">' + (isLunasAll ? 'Total Dibayar' : 'Total Tagihan') + '</td>' +
              '<td style="padding:9px 6px;font-weight:800;">:</td>' +
              '<td style="padding:9px 12px;text-align:right;font-weight:900;font-size:13px;">Rp ' + grand.toLocaleString('id-ID') + '</td>' +
            '</tr>' +
          '</table>' +

          '<div style="text-align:center;margin-top:16px;">' +
            sigImgHtml +
            '<div style="border-top:1px solid #94a3b8;width:160px;margin:0 auto;padding-top:5px;font-size:11px;font-weight:700;color:#475569;">Signature</div>' +
            '<div style="font-size:10px;color:#64748b;margin-top:2px;">' + escExcelHtml_(bp.namaUsaha) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

  openModal(
    '<div class="modal-card" style="max-width:860px;">' +
      '<div class="modal-header">' +
        '<div><h3 style="margin:0;">🧾 Preview Invoice Jasa Jahit: #' + escExcelHtml_(docCode) + '</h3></div>' +
        '<div style="display:flex;gap:8px;">' +
          '<button type="button" class="btn btn-primary btn-sm" onclick="printJahitInvoicePDF(\'' + escExcelHtml_(docCode) + '\')">💾 Simpan PDF / Cetak</button>' +
          '<button type="button" class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="modal-body" style="background:#e2e8f0;padding:16px;max-height:78vh;overflow-y:auto;">' +
        '<div style="max-width:760px;margin:0 auto;box-shadow:0 4px 16px rgba(0,0,0,0.12);border-radius:8px;overflow:hidden;">' + invHtml + '</div>' +
      '</div>' +
    '</div>'
  );
}

function printJahitInvoicePDF(docCode) {
  var area = document.getElementById('jahitInvoicePrintArea');
  if (!area) return;
  var win = window.open('', '_blank', 'width=850,height=700');
  if (!win) {
    window.print();
    return;
  }
  win.document.write(
    '<!DOCTYPE html><html><head><title>Invoice_Jahit_' + (docCode || 'ARTEES') + '</title>' +
    '<style>@page{size:A4;margin:10mm;} body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style>' +
    '</head><body>' + area.outerHTML +
    '<script>window.onload=function(){setTimeout(function(){window.print();},400);};<\/script>' +
    '</body></html>'
  );
  win.document.close();
}

// MASTER MODEL & TARIF JAHIT MODAL (KHUSUS OWNER & ADMIN)
function openMasterModelModal(skipFetch) {
  var models = window.cachedMasterModels || [];
  var rows = models.map(function(m, idx) {
    var tarifVal = Number(m.tarifJahit) || 0;
    return '<tr>' +
      '<td>' +
        '<strong>' + m.namaModel + '</strong>' +
        (tarifVal <= 0 ? ' <span style="background:#fef3c7;color:#b45309;font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;">⚠️ Tarif Belum Diisi</span>' : '') +
      '</td>' +
      '<td>' +
        '<input type="number" id="mmInlineTarif_' + idx + '" class="input-control" style="width:130px;font-size:12px;font-weight:700;" value="' + tarifVal + '" min="0">' +
      '</td>' +
      '<td>' +
        '<div style="display:flex;gap:4px;">' +
          '<button type="button" class="btn btn-primary btn-sm" id="btnSaveMMRow_' + idx + '" onclick="saveInlineMasterModelTarif(\'' + m.modelId + '\', \'' + m.namaModel.replace(/'/g, "\\'") + '\', ' + idx + ')">Simpan Tarif</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteMasterModel(\'' + m.modelId + '\', \'' + m.namaModel.replace(/'/g, "\\'") + '\')">Hapus</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }).join('');

  var content =
    '<div class="modal-card" style="max-width:680px;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">⚙️ Master Model Jersey & Tarif Jahit Standar</h3>' +
          '<small style="color:var(--text-muted);">Daftar model otomatis tersinkron dari 💲 Pricelist Jual — Admin cukup isi Tarif Jahit per PCS</small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="background:#eff6ff;border:1px solid #bfdbfe;color:#1e40af;padding:8px 12px;border-radius:8px;font-size:12px;margin-bottom:12px;">' +
          'ℹ️ Model baru yang ditambahkan di <strong>💲 Master Pricelist Harga Jual</strong> otomatis muncul di sini untuk diisi tarif jahitnya agar sinkron ke Invoice Jahit Mingguan.' +
        '</div>' +
        '<div class="table-responsive" style="max-height:360px;overflow-y:auto;">' +
          '<table class="data-table" style="font-size:12px;"><thead><tr><th>Nama Model (Sinkron Pricelist)</th><th>Tarif Jahit / PCS (Rp)</th><th>Aksi</th></tr></thead><tbody>' + (rows || '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:16px;">Belum ada model. Tambahkan model di 💲 Pricelist Jual.</td></tr>') + '</tbody></table>' +
        '</div>' +
      '</div>' +
    '</div>';
  openModal(content);

  if (!skipFetch) {
    callBackend('apiGetMasterModels').then(function(mdls) {
      window.cachedMasterModels = mdls || [];
      if (window.cachedSJData) window.cachedSJData.masterModels = window.cachedMasterModels;
      openMasterModelModal(true);
    });
  }
}

function saveInlineMasterModelTarif(modelId, namaModel, idx) {
  var inp = document.getElementById('mmInlineTarif_' + idx);
  var btn = document.getElementById('btnSaveMMRow_' + idx);
  var tarif = inp ? (parseFloat(inp.value) || 0) : 0;
  callBackend('apiSaveMasterModel', {
    modelId: modelId,
    namaModel: namaModel,
    tarifJahit: tarif,
    catatan: 'Tarif Jahit Standar'
  }, btn).then(function(res) {
    showToast(res.message || 'Tarif jahit disimpan!', 'success');
    return callBackend('apiGetMasterModels');
  }).then(function(mdls) {
    window.cachedMasterModels = mdls || [];
    if (window.cachedSJData) window.cachedSJData.masterModels = window.cachedMasterModels;
    openMasterModelModal(true);
  });
}

function handleDeleteMasterModel(modelId, nama) {
  if (!confirm('Hapus model "' + nama + '" dari daftar Dropdown Master?')) return;
  callBackend('apiDeleteMasterModel', modelId).then(function(res) {
    showToast(res.message, 'success');
    callBackend('apiGetMasterModels').then(function(mdls) {
      window.cachedMasterModels = mdls || [];
      if (window.cachedSJData) window.cachedSJData.masterModels = window.cachedMasterModels;
      openMasterModelModal();
    });
  });
}

// EDIT & HAPUS SURAT JALAN KONVEKSI
function openEditSuratJalanModal(noSJ) {
  var sj = (window.cachedSJData && window.cachedSJData.suratJalanList || []).find(function(x) { return x.noSuratJalan === noSJ; });
  if (!sj) return;

  var rowsHtml = sj.lines.map(function(ln, idx) {
    return '<div style="display:grid;grid-template-columns:1.2fr 1.4fr 90px;gap:8px;align-items:center;padding:8px 10px;border-bottom:1px solid #f1f5f9;">' +
      '<div style="font-size:12px;"><strong>' + ln.nomorOrder + '</strong><br><small style="color:var(--text-muted);">' + ln.namaPelanggan + '</small></div>' +
      '<div>' +
        '<select id="editSjModel_' + idx + '" class="select-control" style="width:100%;font-size:11px;padding:4px 6px;">' +
          buildMasterModelOptions(ln.namaModel) +
        '</select>' +
      '</div>' +
      '<div>' +
        '<input type="number" id="editSjPcs_' + idx + '" class="input-control" style="width:100%;font-size:12px;padding:4px 6px;" min="1" value="' + ln.jmlKirim + '">' +
      '</div>' +
    '</div>';
  }).join('');

  var content =
    '<div class="modal-card" style="max-width:720px;width:95vw;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">Edit Surat Jalan: ' + sj.noSuratJalan + '</h3>' +
          '<small style="color:var(--text-muted);">Perbarui Mitra Konveksi, Tanggal, Model Jersey, atau Jumlah PCS</small>' +
        '</div>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveEditSuratJalan(event, \'' + sj.noSuratJalan + '\')">' +
          '<div style="display:grid;grid-template-columns:1.3fr 0.9fr 1fr;gap:10px;margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Nama Mitra Konveksi *</label>' +
              '<input type="text" id="editSjKonveksi" class="input-control" style="width:100%;" value="' + (sj.namaKonveksi || '').replace(/"/g, '&quot;') + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Tanggal Kirim *</label>' +
              '<input type="date" id="editSjTanggal" class="input-control" style="width:100%;" value="' + (sj.tanggal || '') + '" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Sesi Kirim</label>' +
              '<select id="editSjSesiKirim" class="select-control" style="width:100%;">' +
                (function() {
                  var curSesi = resolveSjSesiKey_(sj);
                  return buildSjSesiOptionsHtml_(curSesi, curSesi === 'REGULER');
                })() +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div style="border:1px solid var(--border-color);border-radius:10px;max-height:260px;overflow-y:auto;margin-bottom:12px;background:#fff;">' +
            rowsHtml +
          '</div>' +
          '<div style="margin-bottom:12px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan Surat Jalan</label>' +
            '<input type="text" id="editSjCatatan" class="input-control" style="width:100%;" value="' + (sj.catatan && sj.catatan !== '-' ? sj.catatan.replace(/"/g, '&quot;') : '') + '">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveEditSJ">Simpan Perubahan</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(content);
}

function handleSaveEditSuratJalan(e, noSJ) {
  e.preventDefault();
  var sj = (window.cachedSJData && window.cachedSJData.suratJalanList || []).find(function(x) { return x.noSuratJalan === noSJ; });
  if (!sj) return;

  var lines = sj.lines.map(function(ln, idx) {
    return {
      kirimId: ln.kirimId,
      namaModel: document.getElementById('editSjModel_' + idx).value,
      jmlKirim: parseInt(document.getElementById('editSjPcs_' + idx).value, 10) || ln.jmlKirim
    };
  });

  var btn = document.getElementById('btnSaveEditSJ');
  var editSesiEl = document.getElementById('editSjSesiKirim');
  var editSesiVal = editSesiEl ? editSesiEl.value : 'KLOTER 1';
  callBackend('apiUpdateSuratJalanBatch', {
    noSuratJalan: noSJ,
    namaKonveksi: document.getElementById('editSjKonveksi').value.trim(),
    tanggal: document.getElementById('editSjTanggal').value,
    sesiKirim: editSesiVal,
    isTambahanSore: editSesiVal === 'SORE',
    catatan: document.getElementById('editSjCatatan').value.trim() || '-',
    lines: lines
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    loadSuratJalanView(document.getElementById('viewContainer'));
  });
}

function handleDeleteSuratJalan(noSJ) {
  if (!confirm('Yakin ingin menghapus Surat Jalan ' + noSJ + '?\nPesanan di dalamnya akan otomatis kembali ke antrean siap kirim.')) return;
  callBackend('apiDeleteSuratJalanBatch', noSJ).then(function(res) {
    showToast(res.message, 'success');
    loadSuratJalanView(document.getElementById('viewContainer'));
  });
}

// ============================================================================
// 11. MASTER PRICELIST JUAL & AUTO-HARGA + IMPORT EXCEL/CSV ORDER CUSTOM
// ============================================================================
function computeAutoPricelistPrice(namaModel, bahanKain, ukuran, tipeOrder, lengan, customAddons) {
  var rules = window.cachedPricelistRules || [];
  if (!rules.length) return 0;

  var m = String(namaModel || '').trim().toLowerCase();
  var b = String(bahanKain || '').trim().toLowerCase();
  var u = String(ukuran || '').trim().toLowerCase();
  var lg = String(lengan || 'Lengan Pendek').trim().toLowerCase();
  if (lg === 'pendek') lg = 'lengan pendek';
  if (lg === 'panjang') lg = 'lengan panjang';
  var customAdj = (typeof computeCustomAddonsTotal === 'function') ? computeCustomAddonsTotal(customAddons) : 0;
  var effTipe = String(tipeOrder || window.currentOrderTipe || 'Online').trim().toLowerCase();
  var isOffline = (effTipe === 'offline');
  var offlineMarkup = 0;
  if (isOffline) {
    offlineMarkup = 5000;
    for (var om = 0; om < rules.length; om++) {
      var rom = rules[om];
      if (String(rom.namaModel || '').trim().toLowerCase() === 'semua model' &&
          String(rom.bahanKain || '').trim().toLowerCase() === 'semua bahan' &&
          String(rom.ukuran || '').trim().toLowerCase() === 'order offline (+markup)') {
        offlineMarkup = Number(rom.hargaJual) || 0;
        break;
      }
    }
  }

  var isStdInput = (
    u === 'xs (dewasa)' || u === 's (dewasa)' || u === 'm (dewasa)' || u === 'l (dewasa)' ||
    u === 'xs' || u === 's' || u === 'm' || u === 'l' ||
    (isOffline && (u === 'xl (dewasa)' || u === 'xl')) ||
    u.indexOf('standar') !== -1
  );
  function isRuleBaseSize(ru) {
    return (ru === 'semua standar (xs-l)' || ru === 'semua standar (xs-xl)' || ru === 'semua standar (s-xl)' || ru === 'standar (xs-l)' || ru === 'standar (xs-xl)' || ru === 'semua');
  }
  function isAllBahan(rbh) {
    return (rbh === 'semua bahan' || rbh === 'semua' || rbh === '');
  }
  function isBahanMatch(ruleBahan, inputBahan) {
    if (ruleBahan === inputBahan) return true;
    if (!ruleBahan || !inputBahan) return false;
    return (inputBahan.indexOf(ruleBahan) !== -1 || ruleBahan.indexOf(inputBahan) !== -1);
  }

  // 1. Kecocokan spesifik penuh (Model + Bahan + Ukuran persis)
  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    if (String(r.namaModel || '').trim().toLowerCase() === m &&
        isBahanMatch(String(r.bahanKain || '').trim().toLowerCase(), b) &&
        String(r.ukuran || '').trim().toLowerCase() === u &&
        Number(r.hargaJual) > 0) {
      return Number(r.hargaJual) + customAdj + offlineMarkup;
    }
  }

  // 1b. Jika ukuran non-standar (misal XXL) punya harga khusus untuk Model + Semua Bahan + Ukuran tsb
  if (!isStdInput) {
    for (var i2 = 0; i2 < rules.length; i2++) {
      var r2 = rules[i2];
      var r2b = String(r2.bahanKain || '').trim().toLowerCase();
      if (String(r2.namaModel || '').trim().toLowerCase() === m &&
          isAllBahan(r2b) &&
          String(r2.ukuran || '').trim().toLowerCase() === u &&
          Number(r2.hargaJual) > 0) {
        return Number(r2.hargaJual) + customAdj + offlineMarkup;
      }
    }
  }

  // 2. Cari harga dasar (Model + Bahan cocok + Semua Standar XS-L / Offline XS-XL)
  var basePrice = 0;
  var usedAllBahanFallback = false;
  for (var j = 0; j < rules.length; j++) {
    var rb = rules[j];
    var rm = String(rb.namaModel || '').trim().toLowerCase();
    var rbh = String(rb.bahanKain || '').trim().toLowerCase();
    var ru = String(rb.ukuran || '').trim().toLowerCase();
    if (rm === m && isBahanMatch(rbh, b) && isRuleBaseSize(ru) && Number(rb.hargaJual) > 0) {
      basePrice = Number(rb.hargaJual);
      break;
    }
  }

  // Fallback jika bahan diatur sebagai 'Semua Bahan'
  if (basePrice <= 0) {
    for (var k = 0; k < rules.length; k++) {
      var rf = rules[k];
      var rfm = String(rf.namaModel || '').trim().toLowerCase();
      var rfb = String(rf.bahanKain || '').trim().toLowerCase();
      var rfu = String(rf.ukuran || '').trim().toLowerCase();
      if (rfm === m && isAllBahan(rfb) && isRuleBaseSize(rfu) && Number(rf.hargaJual) > 0) {
        basePrice = Number(rf.hargaJual);
        usedAllBahanFallback = true;
        break;
      }
    }
  }

  if (basePrice <= 0) return 0;

  // 2b. Jika memakai harga dasar 'Semua Bahan', cek selisih harga per Bahan (Semua Model + Bahan Tertentu + Semua Standar)
  if (usedAllBahanFallback && b && !isAllBahan(b)) {
    for (var mb = 0; mb < rules.length; mb++) {
      var rmb = rules[mb];
      var rmbM = String(rmb.namaModel || '').trim().toLowerCase();
      var rmbB = String(rmb.bahanKain || '').trim().toLowerCase();
      var rmbU = String(rmb.ukuran || '').trim().toLowerCase();
      if (rmbM === 'semua model' && !isAllBahan(rmbB) && isBahanMatch(rmbB, b) && isRuleBaseSize(rmbU)) {
        basePrice = Math.max(0, basePrice + (Number(rmb.hargaJual) || 0));
        break;
      }
    }
  }

  // 2c. Cek selisih harga per Model Lengan (Semua Model + Semua Bahan + 'Lengan: <nama>')
  var lenganAdj = 0;
  for (var li = 0; li < rules.length; li++) {
    var rl = rules[li];
    var rlm = String(rl.namaModel || '').trim().toLowerCase();
    var rlb = String(rl.bahanKain || '').trim().toLowerCase();
    var rlu = String(rl.ukuran || '').trim().toLowerCase();
    if (rlm === 'semua model' && isAllBahan(rlb) && rlu.indexOf('lengan:') === 0) {
      var rlName = rlu.substring(7).trim();
      if (rlName === 'pendek') rlName = 'lengan pendek';
      if (rlName === 'panjang') rlName = 'lengan panjang';
      if (rlName === lg) {
        lenganAdj = Number(rl.hargaJual) || 0;
        break;
      }
    }
  }

  // Jika ukuran standar (Online: XS-L, Offline: XS-XL), langsung pakai harga dasar + lengan + custom + markup Offline
  if (isStdInput) {
    return Math.max(0, basePrice + lenganAdj + customAdj + offlineMarkup);
  }

  // 3. Cek penyesuaian harga per ukuran (Semua Model + Bahan cocok / Semua Bahan + Ukuran)
  var sizeAdj = 0;
  for (var s = 0; s < rules.length; s++) {
    var rs = rules[s];
    var rsm = String(rs.namaModel || '').trim().toLowerCase();
    var rsb = String(rs.bahanKain || '').trim().toLowerCase();
    var rsu = String(rs.ukuran || '').trim().toLowerCase();
    if (rsm === 'semua model' && (rsb === b || isAllBahan(rsb)) && rsu === u) {
      sizeAdj = Number(rs.hargaJual) || 0;
      break;
    }
  }

  return Math.max(0, basePrice + lenganAdj + sizeAdj + customAdj + offlineMarkup);
}

function recalcAllItemsFromPricelist() {
  if (!window.currentOrderItems || !window.cachedPricelistRules) return;
  for (var i = 0; i < window.currentOrderItems.length; i++) {
    var it = window.currentOrderItems[i];
    var autoHarga = computeAutoPricelistPrice(it.namaModel, it.materialKain, it.ukuran, null, it.lengan, it.customAddons);
    if (autoHarga > 0) {
      it.harga = autoHarga;
    }
  }
}

function buildPricelistBodyHtml(isPageMode) {
  return '' +
    '<div style="background:linear-gradient(135deg,#eff6ff 0%,#f5f3ff 100%);border:1px solid #c7d2fe;border-radius:12px;padding:12px 16px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">' +
      '<div style="font-size:12px;color:#1e1b4b;font-weight:700;">🧮 Rumus Otomatis: <span style="color:#4338ca;">Harga Akhir = Harga Model (Online XS–L) + Selisih Bahan + Selisih Lengan + Selisih Size + Custom/Aksesoris + Selisih Offline</span></div>' +
      '<div style="font-size:11px;color:#475569;">Standar Online: <strong>XS–L</strong> • Standar Offline: <strong>XS–XL</strong></div>' +
    '</div>' +

    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;align-items:start;">' +
      '<div style="background:#ffffff;border:1px solid var(--border-color);border-radius:12px;padding:14px;box-shadow:var(--shadow-sm);">' +
        '<div style="margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;color:#0f172a;">👕 1. Harga Dasar Model</h4>' +
          '<small style="color:var(--text-muted);font-size:11px;">Patokan harga dasar Online (XS–L)</small>' +
        '</div>' +
        '<form onsubmit="handleSavePricelistBox1(event)" style="background:#f8fafc;padding:10px;border-radius:8px;border:1px solid var(--border-color);margin-bottom:10px;">' +
          '<input type="hidden" id="prcModelEditId" value="">' +
          '<div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;margin-bottom:8px;">' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Nama Model *</label>' +
              '<input type="text" id="prcModelName" class="input-control" style="width:100%;font-size:12px;" placeholder="cth: Jersey V-Neck" autocomplete="off" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Harga Dasar (Rp) *</label>' +
              '<input type="number" id="prcModelPrice" class="input-control" style="width:100%;font-size:12px;" placeholder="75000" min="0" required>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="submit" class="btn btn-primary btn-sm" id="btnSavePrcModel">Simpan Model</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="resetPricelistBox1()">Reset</button>' +
          '</div>' +
        '</form>' +
        '<div class="table-responsive" id="pricelistBox1Table"><p style="padding:12px;color:var(--text-muted);font-size:12px;">Memuat...</p></div>' +
      '</div>' +

      '<div style="background:#ffffff;border:1px solid var(--border-color);border-radius:12px;padding:14px;box-shadow:var(--shadow-sm);">' +
        '<div style="margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;color:#0f172a;">🧵 2. Database Bahan &amp; Selisih</h4>' +
          '<small style="color:var(--text-muted);font-size:11px;">Otomatis tampil di pilihan Bahan Form Order</small>' +
        '</div>' +
        '<form onsubmit="handleSavePricelistBox2(event)" style="background:#f8fafc;padding:10px;border-radius:8px;border:1px solid var(--border-color);margin-bottom:10px;">' +
          '<input type="hidden" id="prcBahanEditId" value="">' +
          '<div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;margin-bottom:8px;">' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Nama Bahan Kain *</label>' +
              '<input type="text" id="prcBahanName" class="input-control" style="width:100%;font-size:12px;" placeholder="cth: Jacquard / Emboss" required>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Selisih Harga (+ / - Rp) *</label>' +
              '<input type="number" id="prcBahanPrice" class="input-control" style="width:100%;font-size:12px;" placeholder="0 atau 10000" value="0" required>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="submit" class="btn btn-primary btn-sm" id="btnSavePrcBahan">Simpan Bahan</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="resetPricelistBox2()">Reset</button>' +
          '</div>' +
        '</form>' +
        '<div class="table-responsive" id="pricelistBox2Table"><p style="padding:12px;color:var(--text-muted);font-size:12px;">Memuat...</p></div>' +
      '</div>' +

      '<div style="background:#ffffff;border:1px solid var(--border-color);border-radius:12px;padding:14px;box-shadow:var(--shadow-sm);">' +
        '<div style="margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;color:#0f172a;">📏 3. Tambahan Size &amp; Offline</h4>' +
          '<small style="color:var(--text-muted);font-size:11px;">Surcharge ukuran besar/anak &amp; markup Order Offline</small>' +
        '</div>' +
        '<form onsubmit="handleSaveOfflineMarkup(event)" style="background:#f5f3ff;padding:10px;border-radius:8px;border:1px solid #ddd6fe;margin-bottom:10px;display:flex;align-items:end;gap:8px;flex-wrap:wrap;">' +
          '<input type="hidden" id="prcOfflineMarkupId" value="">' +
          '<div style="flex:1;min-width:150px;">' +
            '<label style="font-size:11px;font-weight:700;color:#5b21b6;">Selisih Order Offline (+Rp)</label>' +
            '<input type="number" id="prcOfflineMarkupVal" class="input-control" style="width:100%;font-size:12px;background:#fff;" value="5000" required>' +
          '</div>' +
          '<button type="submit" class="btn btn-primary btn-sm" id="btnSaveOfflineMarkup">Simpan Offline</button>' +
        '</form>' +
        '<form onsubmit="handleSavePricelistBox3(event)" style="background:#f8fafc;padding:10px;border-radius:8px;border:1px solid var(--border-color);margin-bottom:10px;">' +
          '<input type="hidden" id="prcSizeEditId" value="">' +
          '<div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;margin-bottom:8px;">' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Ukuran / Size *</label>' +
              '<select id="prcSizeName" class="select-control" style="width:100%;font-size:12px;">' +
                '<option value="XL (Dewasa)">XL (Khusus Online)</option>' +
                '<option value="XXL (Dewasa)">XXL (Dewasa)</option>' +
                '<option value="3XL (Dewasa)">3XL (Dewasa)</option>' +
                '<option value="4XL (Dewasa)">4XL (Dewasa)</option>' +
                '<option value="5XL (Dewasa)">5XL (Dewasa)</option>' +
                '<option value="Anak (2-4 Thn)">Anak (2-4 Thn)</option>' +
                '<option value="Anak (5-7 Thn)">Anak (5-7 Thn)</option>' +
                '<option value="Anak (8-12 Thn)">Anak (8-12 Thn)</option>' +
                '<option value="Custom (LD/Pjg)">Custom (LD/Pjg)</option>' +
              '</select>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Selisih (+ / - Rp) *</label>' +
              '<input type="number" id="prcSizePrice" class="input-control" style="width:100%;font-size:12px;" placeholder="10000 atau -15000" required>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="submit" class="btn btn-primary btn-sm" id="btnSavePrcSize">Simpan Size</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="resetPricelistBox3()">Reset</button>' +
          '</div>' +
        '</form>' +
        '<div class="table-responsive" id="pricelistBox3Table"><p style="padding:12px;color:var(--text-muted);font-size:12px;">Memuat...</p></div>' +
      '</div>' +

      '<div style="background:#ffffff;border:1px solid var(--border-color);border-radius:12px;padding:14px;box-shadow:var(--shadow-sm);">' +
        '<div style="margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;color:#0f172a;">🦾 4. Database Lengan &amp; Selisih</h4>' +
          '<small style="color:var(--text-muted);font-size:11px;">Otomatis tampil di pilihan Lengan Form Order</small>' +
        '</div>' +
        '<form onsubmit="handleSavePricelistBox4(event)" style="background:#f8fafc;padding:10px;border-radius:8px;border:1px solid var(--border-color);margin-bottom:10px;">' +
          '<input type="hidden" id="prcLenganEditId" value="">' +
          '<div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;margin-bottom:8px;">' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Model Lengan *</label>' +
              '<input type="text" id="prcLenganName" list="prcLenganList" class="input-control" style="width:100%;font-size:12px;" placeholder="cth: Lengan Panjang" required>' +
              '<datalist id="prcLenganList">' +
                '<option value="Lengan Pendek">' +
                '<option value="Lengan Panjang">' +
                '<option value="Reglan Pendek">' +
                '<option value="Reglan Panjang">' +
              '</datalist>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Selisih Harga (+ / - Rp) *</label>' +
              '<input type="number" id="prcLenganPrice" class="input-control" style="width:100%;font-size:12px;" placeholder="0 atau 10000" value="0" required>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="submit" class="btn btn-primary btn-sm" id="btnSavePrcLengan">Simpan Lengan</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="resetPricelistBox4()">Reset</button>' +
          '</div>' +
        '</form>' +
        '<div class="table-responsive" id="pricelistBox4Table"><p style="padding:12px;color:var(--text-muted);font-size:12px;">Memuat...</p></div>' +
      '</div>' +

      '<div style="background:#ffffff;border:1px solid var(--border-color);border-radius:12px;padding:14px;box-shadow:var(--shadow-sm);">' +
        '<div style="margin-bottom:10px;">' +
          '<h4 style="margin:0;font-size:14px;color:#0f172a;">✨ 5. Database Custom / Aksesoris</h4>' +
          '<small style="color:var(--text-muted);font-size:11px;">Otomatis tampil sebagai pilihan centang di Form Order (bisa pilih lebih dari 1)</small>' +
        '</div>' +
        '<form onsubmit="handleSavePricelistBox5(event)" style="background:#f8fafc;padding:10px;border-radius:8px;border:1px solid var(--border-color);margin-bottom:10px;">' +
          '<input type="hidden" id="prcCustomEditId" value="">' +
          '<div style="display:grid;grid-template-columns:1.2fr 1fr;gap:8px;margin-bottom:8px;">' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Nama Custom / Aksesoris *</label>' +
              '<input type="text" id="prcCustomName" list="prcCustomList" class="input-control" style="width:100%;font-size:12px;" placeholder="cth: Pecah Pola / Celana Pakai Tali" required>' +
              '<datalist id="prcCustomList">' +
                '<option value="Pecah Pola">' +
                '<option value="Celana Pakai Tali">' +
                '<option value="Kerah Rib / Variasi">' +
                '<option value="Saku Celana / Resleting">' +
                '<option value="Logo Woven / Polyflex">' +
              '</datalist>' +
            '</div>' +
            '<div>' +
              '<label style="font-size:11px;font-weight:600;">Tambahan (+ / - Rp) *</label>' +
              '<input type="number" id="prcCustomPrice" class="input-control" style="width:100%;font-size:12px;" placeholder="5000 atau 15000" value="0" required>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="submit" class="btn btn-primary btn-sm" id="btnSavePrcCustom">Simpan Custom</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="resetPricelistBox5()">Reset</button>' +
          '</div>' +
        '</form>' +
        '<div class="table-responsive" id="pricelistBox5Table"><p style="padding:12px;color:var(--text-muted);font-size:12px;">Memuat...</p></div>' +
      '</div>' +
    '</div>' +
    '<div id="pricelistLegacyBox" style="margin-top:16px;"></div>';
}

function loadPricelistView(container, silent) {
  if (!container) return Promise.resolve();
  var isSilent = !!(silent && document.getElementById('pricelistBox1Table'));
  if (!isSilent) {
    container.innerHTML =
      '<div class="content-card">' +
        '<div class="card-header">' +
          '<div>' +
            '<h3>💲 Master Pricelist Harga Jual (Online &amp; Offline)</h3>' +
            '<small style="color:var(--text-muted);">Atur Harga Dasar Model, Database Bahan Kain, &amp; Tambahan Size secara terpisah agar mudah dikelola</small>' +
          '</div>' +
        '</div>' +
        '<div style="padding:16px 20px;">' + buildPricelistBodyHtml(true) + '</div>' +
      '</div>';
  }

  return callBackend('apiGetPricelist', '').then(function(res) {
    window.cachedPricelistRules = (res && res.rules) ? res.rules : [];
    if (res && res.models && res.models.length > 0) {
      window.cachedMasterModels = res.models;
      var dl = document.getElementById('prcModelList');
      if (dl) {
        dl.innerHTML = res.models.map(function(m) {
          return '<option value="' + m.namaModel + '">';
        }).join('');
      }
    }
    renderPricelistTable();
  });
}

function openPricelistModal() {
  if (typeof closeModal === 'function') closeModal();
  switchTab('pricelist');
}

function renderPricelistTable() {
  var box1 = document.getElementById('pricelistBox1Table');
  var box2 = document.getElementById('pricelistBox2Table');
  var box3 = document.getElementById('pricelistBox3Table');
  var box4 = document.getElementById('pricelistBox4Table');
  var box5 = document.getElementById('pricelistBox5Table');
  var legBox = document.getElementById('pricelistLegacyBox');
  if (!box1 || !box2 || !box3) return;

  var rules = window.cachedPricelistRules || [];
  var isBaseSize = function(u) {
    var ru = String(u || '').trim().toLowerCase();
    return (ru === 'semua standar (xs-l)' || ru === 'semua standar (xs-xl)' || ru === 'semua standar (s-xl)' || ru === 'standar (xs-l)' || ru === 'standar (xs-xl)' || ru === 'semua');
  };
  var isAllMat = function(b) {
    var rb = String(b || '').trim().toLowerCase();
    return (rb === 'semua bahan' || rb === 'semua' || rb === '');
  };

  var modelRules = [];
  var bahanRules = [];
  var sizeRules = [];
  var lenganRules = [];
  var customRules = [];
  var legacyRules = [];
  var offlineRule = null;

  for (var i = 0; i < rules.length; i++) {
    var r = rules[i];
    var mLow = String(r.namaModel || '').trim().toLowerCase();
    var bLow = String(r.bahanKain || '').trim().toLowerCase();
    var uLow = String(r.ukuran || '').trim().toLowerCase();

    if (mLow === 'semua model' && isAllMat(bLow) && uLow === 'order offline (+markup)') {
      offlineRule = r;
    } else if (mLow === 'semua model' && isAllMat(bLow) && uLow.indexOf('lengan:') === 0) {
      lenganRules.push(r);
    } else if (mLow === 'semua model' && isAllMat(bLow) && uLow.indexOf('custom:') === 0) {
      customRules.push(r);
    } else if (mLow !== 'semua model' && isAllMat(bLow) && isBaseSize(uLow)) {
      modelRules.push(r);
    } else if (mLow === 'semua model' && !isAllMat(bLow) && isBaseSize(uLow)) {
      bahanRules.push(r);
    } else if (mLow === 'semua model' && isAllMat(bLow) && !isBaseSize(uLow)) {
      sizeRules.push(r);
    } else {
      legacyRules.push(r);
    }
  }

  var offIdEl = document.getElementById('prcOfflineMarkupId');
  var offValEl = document.getElementById('prcOfflineMarkupVal');
  if (offIdEl) offIdEl.value = offlineRule ? offlineRule.priceId : '';
  if (offValEl) offValEl.value = offlineRule ? offlineRule.hargaJual : 5000;

  var fmtSelisih = function(val) {
    var n = Number(val) || 0;
    if (n === 0) return '<span style="color:#64748b;">Rp 0 (Standar)</span>';
    return '<span style="color:' + (n > 0 ? '#059669' : '#dc2626') + ';font-weight:700;">' + (n > 0 ? '+Rp ' : '-Rp ') + Math.abs(n).toLocaleString('id-ID') + '</span>';
  };

  box1.innerHTML = modelRules.length === 0
    ? '<p style="padding:12px;color:var(--text-muted);font-size:12px;">Belum ada harga dasar model.</p>'
    : '<table class="data-table" style="font-size:12px;"><thead><tr><th>Model Jersey</th><th>Harga (Online XS–L)</th><th>Aksi</th></tr></thead><tbody>' +
      modelRules.map(function(r) {
        return '<tr><td><strong>' + r.namaModel + '</strong></td><td style="font-weight:700;color:var(--primary);">Rp ' + (Number(r.hargaJual) || 0).toLocaleString('id-ID') + '</td>' +
          '<td><div style="display:flex;gap:4px;"><button type="button" class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="editPricelistBox1(\'' + r.priceId + '\')">Edit</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeletePricelistRule(\'' + r.priceId + '\')">Hapus</button></div></td></tr>';
      }).join('') + '</tbody></table>';

  box2.innerHTML = bahanRules.length === 0
    ? '<p style="padding:12px;color:var(--text-muted);font-size:12px;">Belum ada database bahan. Tambahkan nama bahan &amp; selisih harganya di atas.</p>'
    : '<table class="data-table" style="font-size:12px;"><thead><tr><th>Nama Bahan Kain</th><th>Selisih Harga</th><th>Aksi</th></tr></thead><tbody>' +
      bahanRules.map(function(r) {
        return '<tr><td><strong>' + r.bahanKain + '</strong></td><td>' + fmtSelisih(r.hargaJual) + '</td>' +
          '<td><div style="display:flex;gap:4px;"><button type="button" class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="editPricelistBox2(\'' + r.priceId + '\')">Edit</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeletePricelistRule(\'' + r.priceId + '\')">Hapus</button></div></td></tr>';
      }).join('') + '</tbody></table>';

  box3.innerHTML = sizeRules.length === 0
    ? '<p style="padding:12px;color:var(--text-muted);font-size:12px;">Belum ada tambahan harga ukuran.</p>'
    : '<table class="data-table" style="font-size:12px;"><thead><tr><th>Ukuran</th><th>Selisih Harga</th><th>Aksi</th></tr></thead><tbody>' +
      sizeRules.map(function(r) {
        var uLbl = r.ukuran === 'XL (Dewasa)' ? 'XL (Khusus Online)' : r.ukuran;
        return '<tr><td><span class="status-pill neutral">' + uLbl + '</span></td><td>' + fmtSelisih(r.hargaJual) + '</td>' +
          '<td><div style="display:flex;gap:4px;"><button type="button" class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="editPricelistBox3(\'' + r.priceId + '\')">Edit</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeletePricelistRule(\'' + r.priceId + '\')">Hapus</button></div></td></tr>';
      }).join('') + '</tbody></table>';

  if (box4) {
    box4.innerHTML = lenganRules.length === 0
      ? '<p style="padding:12px;color:var(--text-muted);font-size:12px;">Belum ada selisih lengan. Tambahkan Lengan Pendek, Lengan Panjang, Reglan Pendek, atau Reglan Panjang di atas.</p>'
      : '<table class="data-table" style="font-size:12px;"><thead><tr><th>Model Lengan</th><th>Selisih Harga</th><th>Aksi</th></tr></thead><tbody>' +
        lenganRules.map(function(r) {
          var lName = String(r.ukuran || '').replace(/^lengan:\s*/i, '');
          return '<tr><td><strong>' + lName + '</strong></td><td>' + fmtSelisih(r.hargaJual) + '</td>' +
            '<td><div style="display:flex;gap:4px;"><button type="button" class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="editPricelistBox4(\'' + r.priceId + '\')">Edit</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeletePricelistRule(\'' + r.priceId + '\')">Hapus</button></div></td></tr>';
        }).join('') + '</tbody></table>';
  }

  if (box5) {
    box5.innerHTML = customRules.length === 0
      ? '<p style="padding:12px;color:var(--text-muted);font-size:12px;">Belum ada item custom/aksesoris. Tambahkan misalnya Pecah Pola atau Celana Pakai Tali di atas.</p>'
      : '<table class="data-table" style="font-size:12px;"><thead><tr><th>Custom / Aksesoris</th><th>Tambahan Harga</th><th>Aksi</th></tr></thead><tbody>' +
        customRules.map(function(r) {
          var cName = String(r.ukuran || '').replace(/^custom:\s*/i, '');
          return '<tr><td><strong>' + cName + '</strong></td><td>' + fmtSelisih(r.hargaJual) + '</td>' +
            '<td><div style="display:flex;gap:4px;"><button type="button" class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="editPricelistBox5(\'' + r.priceId + '\')">Edit</button>' +
            '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeletePricelistRule(\'' + r.priceId + '\')">Hapus</button></div></td></tr>';
        }).join('') + '</tbody></table>';
  }

  if (legBox) {
    legBox.innerHTML = '';
  }
}

function savePricelistPayload(payload, btn, resetFn) {
  callBackend('apiSavePricelistRule', payload, btn).then(function(res) {
    showToast(res.message || 'Pricelist disimpan!', 'success');
    if (typeof resetFn === 'function') resetFn();
    return callBackend('apiGetPricelist', '');
  }).then(function(res2) {
    if (res2 && res2.rules) {
      window.cachedPricelistRules = res2.rules;
      if (res2.models) window.cachedMasterModels = res2.models;
      renderPricelistTable();
    }
  });
}

function resetPricelistBox1() {
  if (document.getElementById('prcModelEditId')) document.getElementById('prcModelEditId').value = '';
  if (document.getElementById('prcModelName')) document.getElementById('prcModelName').value = '';
  if (document.getElementById('prcModelPrice')) document.getElementById('prcModelPrice').value = '';
}
function editPricelistBox1(priceId) {
  var r = (window.cachedPricelistRules || []).find(function(x) { return x.priceId === priceId; });
  if (!r) return;
  document.getElementById('prcModelEditId').value = r.priceId;
  document.getElementById('prcModelName').value = r.namaModel;
  document.getElementById('prcModelPrice').value = r.hargaJual;
}
function handleSavePricelistBox1(e) {
  e.preventDefault();
  savePricelistPayload({
    priceId: document.getElementById('prcModelEditId').value,
    namaModel: document.getElementById('prcModelName').value.trim(),
    bahanKain: 'Semua Bahan',
    ukuran: 'Semua Standar (XS-L)',
    hargaJual: Number(document.getElementById('prcModelPrice').value) || 0
  }, document.getElementById('btnSavePrcModel'), resetPricelistBox1);
}

function resetPricelistBox2() {
  if (document.getElementById('prcBahanEditId')) document.getElementById('prcBahanEditId').value = '';
  if (document.getElementById('prcBahanName')) document.getElementById('prcBahanName').value = '';
  if (document.getElementById('prcBahanPrice')) document.getElementById('prcBahanPrice').value = '0';
}
function editPricelistBox2(priceId) {
  var r = (window.cachedPricelistRules || []).find(function(x) { return x.priceId === priceId; });
  if (!r) return;
  document.getElementById('prcBahanEditId').value = r.priceId;
  document.getElementById('prcBahanName').value = r.bahanKain;
  document.getElementById('prcBahanPrice').value = r.hargaJual;
}
function handleSavePricelistBox2(e) {
  e.preventDefault();
  savePricelistPayload({
    priceId: document.getElementById('prcBahanEditId').value,
    namaModel: 'Semua Model',
    bahanKain: document.getElementById('prcBahanName').value.trim(),
    ukuran: 'Semua Standar (XS-L)',
    hargaJual: Number(document.getElementById('prcBahanPrice').value) || 0
  }, document.getElementById('btnSavePrcBahan'), resetPricelistBox2);
}

function resetPricelistBox3() {
  if (document.getElementById('prcSizeEditId')) document.getElementById('prcSizeEditId').value = '';
  if (document.getElementById('prcSizePrice')) document.getElementById('prcSizePrice').value = '';
}
function editPricelistBox3(priceId) {
  var r = (window.cachedPricelistRules || []).find(function(x) { return x.priceId === priceId; });
  if (!r) return;
  document.getElementById('prcSizeEditId').value = r.priceId;
  document.getElementById('prcSizeName').value = r.ukuran;
  document.getElementById('prcSizePrice').value = r.hargaJual;
}
function handleSavePricelistBox3(e) {
  e.preventDefault();
  savePricelistPayload({
    priceId: document.getElementById('prcSizeEditId').value,
    namaModel: 'Semua Model',
    bahanKain: 'Semua Bahan',
    ukuran: document.getElementById('prcSizeName').value,
    hargaJual: Number(document.getElementById('prcSizePrice').value) || 0
  }, document.getElementById('btnSavePrcSize'), resetPricelistBox3);
}

function resetPricelistBox4() {
  if (document.getElementById('prcLenganEditId')) document.getElementById('prcLenganEditId').value = '';
  if (document.getElementById('prcLenganName')) document.getElementById('prcLenganName').value = '';
  if (document.getElementById('prcLenganPrice')) document.getElementById('prcLenganPrice').value = '0';
}
function editPricelistBox4(priceId) {
  var r = (window.cachedPricelistRules || []).find(function(x) { return x.priceId === priceId; });
  if (!r) return;
  document.getElementById('prcLenganEditId').value = r.priceId;
  document.getElementById('prcLenganName').value = String(r.ukuran || '').replace(/^lengan:\s*/i, '');
  document.getElementById('prcLenganPrice').value = r.hargaJual;
}
function handleSavePricelistBox4(e) {
  e.preventDefault();
  var rawLengan = document.getElementById('prcLenganName').value.trim();
  if (!rawLengan) return;
  savePricelistPayload({
    priceId: document.getElementById('prcLenganEditId').value,
    namaModel: 'Semua Model',
    bahanKain: 'Semua Bahan',
    ukuran: 'Lengan: ' + rawLengan,
    hargaJual: Number(document.getElementById('prcLenganPrice').value) || 0
  }, document.getElementById('btnSavePrcLengan'), resetPricelistBox4);
}

function resetPricelistBox5() {
  if (document.getElementById('prcCustomEditId')) document.getElementById('prcCustomEditId').value = '';
  if (document.getElementById('prcCustomName')) document.getElementById('prcCustomName').value = '';
  if (document.getElementById('prcCustomPrice')) document.getElementById('prcCustomPrice').value = '0';
}
function editPricelistBox5(priceId) {
  var r = (window.cachedPricelistRules || []).find(function(x) { return x.priceId === priceId; });
  if (!r) return;
  document.getElementById('prcCustomEditId').value = r.priceId;
  document.getElementById('prcCustomName').value = String(r.ukuran || '').replace(/^custom:\s*/i, '');
  document.getElementById('prcCustomPrice').value = r.hargaJual;
}
function handleSavePricelistBox5(e) {
  e.preventDefault();
  var rawCustom = document.getElementById('prcCustomName').value.trim();
  if (!rawCustom) return;
  savePricelistPayload({
    priceId: document.getElementById('prcCustomEditId').value,
    namaModel: 'Semua Model',
    bahanKain: 'Semua Bahan',
    ukuran: 'Custom: ' + rawCustom,
    hargaJual: Number(document.getElementById('prcCustomPrice').value) || 0
  }, document.getElementById('btnSavePrcCustom'), resetPricelistBox5);
}

function handleSaveOfflineMarkup(e) {
  e.preventDefault();
  savePricelistPayload({
    priceId: document.getElementById('prcOfflineMarkupId').value,
    namaModel: 'Semua Model',
    bahanKain: 'Semua Bahan',
    ukuran: 'Order Offline (+Markup)',
    hargaJual: Number(document.getElementById('prcOfflineMarkupVal').value) || 0
  }, document.getElementById('btnSaveOfflineMarkup'));
}

function handleDeletePricelistRule(priceId) {
  if (!confirm('Hapus aturan harga ' + priceId + '?')) return;
  callBackend('apiDeletePricelistRule', priceId).then(function(res) {
    showToast(res.message || 'Aturan dihapus.', 'success');
    return callBackend('apiGetPricelist', '');
  }).then(function(res2) {
    if (res2 && res2.rules) {
      window.cachedPricelistRules = res2.rules;
      renderPricelistTable();
    }
  });
}

function openImportOrderExcelModal() {
  var existing = document.getElementById('importOrderExcelSubModal');
  if (existing) existing.remove();

  var sub = document.createElement('div');
  sub.id = 'importOrderExcelSubModal';
  sub.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.6);z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;';
  sub.innerHTML =
    '<div class="modal-card" style="max-width:720px;width:100%;max-height:90vh;overflow-y:auto;">' +
      '<div class="modal-header">' +
        '<div>' +
          '<h3 style="margin:0;">📥 Import Order Custom via Excel / CSV</h3>' +
          '<small style="color:var(--text-muted);">Untuk order tim/partai besar: upload file CSV atau copy-paste langsung baris dari Excel</small>' +
        '</div>' +
        '<button type="button" class="btn-icon btn-secondary" onclick="document.getElementById(\'importOrderExcelSubModal\').remove()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;background:#f8fafc;padding:10px;border-radius:8px;border:1px solid var(--border-color);">' +
          '<div style="font-size:12px;">' +
            '<strong>Format Kolom:</strong> <code>Model Jersey | Bahan Kain | Ukuran | Lengan | Nama Pemain | No Punggung | Harga (Opsional)</code>' +
          '</div>' +
          '<button type="button" class="btn btn-secondary btn-sm" onclick="downloadOrderExcelTemplate()" style="font-weight:700;">📄 Download Template CSV</button>' +
        '</div>' +
        '<div style="margin-bottom:10px;">' +
          '<label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">1. Upload File CSV (hasil Save As CSV dari Excel):</label>' +
          '<input type="file" accept=".csv,.txt" class="input-control" style="width:100%;" onchange="handleOrderExcelFileUpload(event)">' +
        '</div>' +
        '<div style="margin-bottom:10px;">' +
          '<label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">2. Atau Copy-Paste Langsung dari Excel (Ctrl+C di Excel lalu Ctrl+V di sini):</label>' +
          '<textarea id="importOrderExcelText" class="input-control" rows="8" style="width:100%;font-family:monospace;font-size:12px;" placeholder="Setelan Jersey Tim Pro&#9;Milano Dryfit Premium 160gsm&#9;L (Dewasa)&#9;Pendek&#9;BUDI&#9;10&#9;&#10;Setelan Jersey Tim Pro&#9;Milano Dryfit Premium 160gsm&#9;XXL (Dewasa)&#9;Panjang&#9;ANDI&#9;7&#9;"></textarea>' +
          '<small style="color:var(--text-muted);">Jika kolom <b>Harga</b> dikosongkan, sistem otomatis menghitung harga dari <b>Master Pricelist</b> sesuai Model + Bahan + Ukuran!</small>' +
        '</div>' +
        '<label style="display:flex;align-items:center;gap:8px;font-size:12px;margin-bottom:12px;cursor:pointer;">' +
          '<input type="checkbox" id="importExcelReplaceCheck" checked>' +
          '<span>Ganti daftar baju yang ada di form saat ini (hilangkan centang jika ingin menambahkan ke daftar)</span>' +
        '</label>' +
        '<div class="modal-footer" style="padding:10px 0 0 0;background:transparent;">' +
          '<button type="button" class="btn btn-secondary" onclick="document.getElementById(\'importOrderExcelSubModal\').remove()">Batal</button>' +
          '<button type="button" class="btn btn-primary" onclick="processImportOrderExcel()">✅ Proses & Masukkan ke Order</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  document.body.appendChild(sub);
}

function downloadOrderExcelTemplate() {
  var defMdl = (typeof getPricelistModels === 'function' && getPricelistModels().length > 0) ? getPricelistModels()[0] : 'Jersey Print Depan';
  var csv = '\uFEFFsep=;\n' +
    'Model Jersey;Bahan Kain;Ukuran;Lengan;Nama Pemain;No Punggung;Harga\n' +
    defMdl + ';Milano;L (Dewasa);Pendek;BUDI;10;\n' +
    defMdl + ';Milano;XL (Dewasa);Pendek;ANDI;7;\n' +
    defMdl + ';Milano;XXL (Dewasa);Panjang;RUDI;1;\n';
  var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'Template_Import_Order_Artees.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function handleOrderExcelFileUpload(event) {
  var file = event.target.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function(e) {
    var ta = document.getElementById('importOrderExcelText');
    if (ta) ta.value = e.target.result || '';
    showToast('File CSV berhasil dimuat! Silakan klik Proses.', 'success');
  };
  reader.readAsText(file);
}

function normalizeImportedSize(rawSize) {
  var trimmed = String(rawSize || '').trim();
  var s = trimmed.toUpperCase().replace(/\s+/g, ' ');
  if (!s) return 'L (Dewasa)';
  var map = {
    'XS': 'XS (Dewasa)', 'XS (DEWASA)': 'XS (Dewasa)',
    'S': 'S (Dewasa)', 'S (DEWASA)': 'S (Dewasa)',
    'M': 'M (Dewasa)', 'M (DEWASA)': 'M (Dewasa)',
    'L': 'L (Dewasa)', 'L (DEWASA)': 'L (Dewasa)',
    'XL': 'XL (Dewasa)', 'XL (DEWASA)': 'XL (Dewasa)',
    'XXL': 'XXL (Dewasa)', 'XXL (DEWASA)': 'XXL (Dewasa)',
    '2XL': 'XXL (Dewasa)', '2XL (DEWASA)': 'XXL (Dewasa)',
    '3XL': '3XL (Dewasa)', '3XL (DEWASA)': '3XL (Dewasa)',
    '4XL': '4XL (Dewasa)', '4XL (DEWASA)': '4XL (Dewasa)',
    '5XL': '5XL (Dewasa)', '5XL (DEWASA)': '5XL (Dewasa)'
  };
  if (map[s]) return map[s];
  return trimmed;
}

function splitImportOrderRow_(rawLine) {
  var line = String(rawLine || '').trim().replace(/[;,\t]+$/g, '').trim();
  if (!line) return [];
  if (line.charAt(0) === '"' && line.charAt(line.length - 1) === '"' && line.indexOf('","') === -1) {
    line = line.slice(1, -1).trim();
  }
  var cleanCell = function(c) {
    var s = String(c || '').trim();
    if (s.length >= 2 && s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') {
      s = s.slice(1, -1).trim();
    }
    return s;
  };
  var tabCols = line.indexOf('\t') !== -1 ? line.split('\t').map(cleanCell) : [];
  var commaCols = line.indexOf(',') !== -1 ? line.split(',').map(cleanCell) : [];
  var semiCols = line.indexOf(';') !== -1 ? line.split(';').map(cleanCell) : [];

  var countFilled = function(arr) {
    var n = 0;
    for (var k = 0; k < arr.length; k++) { if (arr[k]) n++; }
    return n;
  };
  if (countFilled(tabCols) >= 3) return tabCols;
  if (countFilled(commaCols) >= 3) return commaCols;
  if (countFilled(semiCols) >= 3) return semiCols;
  return commaCols.length > 0 ? commaCols : (tabCols.length > 0 ? tabCols : (semiCols.length > 0 ? semiCols : [line]));
}

function processImportOrderExcel() {
  var ta = document.getElementById('importOrderExcelText');
  var raw = ta ? ta.value.trim() : '';
  if (!raw) {
    showToast('Tempel data Excel atau upload file CSV terlebih dahulu.', 'error');
    return;
  }

  var defMaterial = document.getElementById('ordMaterialKain') ? document.getElementById('ordMaterialKain').value : 'Milano';
  var defModel = (typeof getPricelistModels === 'function' && getPricelistModels().length > 0) ? getPricelistModels()[0] : ((window.cachedMasterModels && window.cachedMasterModels.length > 0) ? window.cachedMasterModels[0].namaModel : 'Jersey Print Depan');

  var lines = raw.split(/\r?\n/);
  var parsedItems = [];

  for (var i = 0; i < lines.length; i++) {
    var rawLine = String(lines[i] || '').replace(/^\uFEFF/, '').trim();
    if (!rawLine || /^sep\s*=/i.test(rawLine)) continue;
    var cols = splitImportOrderRow_(rawLine);
    if (!cols.length) continue;
    var hasAnyValue = cols.some(function(c) { return !!c; });
    if (!hasAnyValue) continue;
    if (cols[0] && cols[0].toLowerCase().indexOf('model') !== -1) {
      continue; // Skip header row
    }

    var model = (cols[0] || '').trim() || defModel;
    var bahan = (cols[1] || '').trim() || defMaterial;
    var ukuran = normalizeImportedSize(cols[2]);
    var lenganRaw = (cols[3] || '').trim().toLowerCase();
    var lengan = lenganRaw.indexOf('panjang') !== -1 ? 'Panjang' : 'Pendek';
    var namaPemain = (cols[4] || '').trim();
    var noPunggung = (cols[5] || '').trim();
    var rawHarga = parseFloat(String(cols[6] || '').replace(/[^\d.-]/g, '')) || 0;
    var autoHarga = rawHarga > 0 ? rawHarga : (computeAutoPricelistPrice(model, bahan, ukuran) || 125000);

    parsedItems.push({
      id: Date.now() + Math.random() + i,
      namaModel: model,
      materialKain: bahan,
      ukuran: ukuran,
      lengan: lengan,
      namaPemain: namaPemain,
      noPunggung: noPunggung,
      harga: autoHarga,
      totalPcs: 1,
      fotoDepan: '',
      fotoBelakang: '',
      fotoKerah: ''
    });
  }

  if (parsedItems.length === 0) {
    showToast('Tidak ada baris data valid yang ditemukan.', 'error');
    return;
  }

  var replace = document.getElementById('importExcelReplaceCheck') && document.getElementById('importExcelReplaceCheck').checked;
  if (replace) {
    window.currentOrderItems = parsedItems;
  } else {
    window.currentOrderItems = (window.currentOrderItems || []).concat(parsedItems);
  }

  var sub = document.getElementById('importOrderExcelSubModal');
  if (sub) sub.remove();

  renderOrderItemsList();
  showToast('Berhasil mengimport ' + parsedItems.length + ' pcs jersey ke dalam order!', 'success');
}

function loadReportView(container) {
  container.innerHTML =
    '<div class="content-card">' +
      '<div class="card-header">' +
        '<div>' +
          '<h3 style="margin:0;">📑 Laporan Bisnis & Rekapitulasi Penjualan</h3>' +
          '<small style="color:var(--text-muted);">Rekap performa penjualan, channel marketplace, model terlaris, dan arus kas</small>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">' +
          '<button class="floor-filter-pill" id="repPer_today" onclick="fetchReportData(\'today\')">Hari Ini</button>' +
          '<button class="floor-filter-pill" id="repPer_7days" onclick="fetchReportData(\'7days\')">7 Hari</button>' +
          '<button class="floor-filter-pill active" id="repPer_30days" onclick="fetchReportData(\'30days\')">30 Hari</button>' +
          '<button class="floor-filter-pill" id="repPer_month" onclick="fetchReportData(\'month\')">Bulan Ini</button>' +
          '<button class="floor-filter-pill" id="repPer_all" onclick="fetchReportData(\'all\')">Semua</button>' +
          '<button class="btn btn-secondary btn-sm" onclick="window.print()">🖨️ Cetak</button>' +
        '</div>' +
      '</div>' +
      '<div id="reportBodyBox" style="padding:16px;">' +
        '<p style="color:var(--text-muted);">Memuat laporan bisnis...</p>' +
      '</div>' +
    '</div>';

  fetchReportData('30days');
}

function fetchReportData(period) {
  window.currentReportPeriod = period || '30days';
  ['today', '7days', '30days', 'month', 'all'].forEach(function(p) {
    var el = document.getElementById('repPer_' + p);
    if (el) {
      if (p === window.currentReportPeriod) el.classList.add('active');
      else el.classList.remove('active');
    }
  });

  return callBackend('apiGetDashboardAnalytics', { period: window.currentReportPeriod }).then(function(res) {
    var box = document.getElementById('reportBodyBox');
    if (!box || !res || !res.kpi) return;
    var k = res.kpi;
    var channels = res.channels || [];
    var topCust = res.topCustomers || [];
    var topModels = res.topModels || [];

    var html =
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:18px;">' +
        '<div style="background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border-color);">' +
          '<div style="font-size:11px;color:var(--text-muted);font-weight:600;">Total Penjualan</div>' +
          '<div style="font-size:18px;font-weight:800;color:var(--primary);">Rp ' + (k.totalOmzet || 0).toLocaleString('id-ID') + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);">' + (k.totalOrders || 0) + ' Order • ' + (k.totalPcs || 0) + ' Pcs</div>' +
        '</div>' +
        '<div style="background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border-color);">' +
          '<div style="font-size:11px;color:var(--text-muted);font-weight:600;">Order Online vs Offline</div>' +
          '<div style="font-size:15px;font-weight:700;">Online: ' + (k.onlinePcs || 0) + ' Pcs</div>' +
          '<div style="font-size:12px;color:var(--text-muted);">Offline: ' + (k.offlinePcs || 0) + ' Pcs</div>' +
        '</div>' +
        '<div style="background:#f8fafc;padding:12px;border-radius:10px;border:1px solid var(--border-color);">' +
          '<div style="font-size:11px;color:var(--text-muted);font-weight:600;">Piutang Belum Lunas</div>' +
          '<div style="font-size:18px;font-weight:800;color:#dc2626;">Rp ' + (k.totalPiutang || 0).toLocaleString('id-ID') + '</div>' +
        '</div>' +
        (res.isOwner && k.estimasiLaba !== null ?
          '<div style="background:#faf5ff;padding:12px;border-radius:10px;border:1px solid #c4b5fd;">' +
            '<div style="font-size:11px;color:#6d28d9;font-weight:700;">👑 Estimasi Laba Bersih (Owner)</div>' +
            '<div style="font-size:18px;font-weight:800;color:#16a34a;">Rp ' + k.estimasiLaba.toLocaleString('id-ID') + '</div>' +
            '<div style="font-size:11px;color:var(--text-muted);">Margin: ' + (k.marginPct || 0) + '%</div>' +
          '</div>' : ''
        ) +
      '</div>' +

      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;">' +
        '<div>' +
          '<h4 style="font-size:13px;font-weight:700;margin-bottom:8px;">Performa Per Channel</h4>' +
          '<table class="data-table"><thead><tr><th>Channel</th><th>Order</th><th>PCS</th><th>Omzet</th></tr></thead><tbody>' +
            (channels.length ? channels.map(function(c) {
              return '<tr><td><strong>' + c.name + '</strong></td><td>' + c.orders + '</td><td>' + c.pcs + '</td><td>Rp ' + c.omzet.toLocaleString('id-ID') + '</td></tr>';
            }).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">Tidak ada data</td></tr>') +
          '</tbody></table>' +
        '</div>' +
        '<div>' +
          '<h4 style="font-size:13px;font-weight:700;margin-bottom:8px;">Top 5 Model Jersey</h4>' +
          '<table class="data-table"><thead><tr><th>Model Jersey</th><th>PCS</th><th>Omzet</th></tr></thead><tbody>' +
            (topModels.length ? topModels.map(function(m) {
              return '<tr><td><strong>' + m.namaModel + '</strong></td><td>' + m.pcs + '</td><td>Rp ' + m.omzet.toLocaleString('id-ID') + '</td></tr>';
            }).join('') : '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);">Tidak ada data</td></tr>') +
          '</tbody></table>' +
        '</div>' +
        '<div>' +
          '<h4 style="font-size:13px;font-weight:700;margin-bottom:8px;">Top 5 Pelanggan / Dropshipper</h4>' +
          '<table class="data-table"><thead><tr><th>Pelanggan</th><th>Order</th><th>PCS</th><th>Omzet</th></tr></thead><tbody>' +
            (topCust.length ? topCust.map(function(c) {
              return '<tr><td><strong>' + c.name + '</strong></td><td>' + c.orders + '</td><td>' + c.pcs + '</td><td>Rp ' + c.omzet.toLocaleString('id-ID') + '</td></tr>';
            }).join('') : '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">Tidak ada data</td></tr>') +
          '</tbody></table>' +
        '</div>' +
      '</div>';

    box.innerHTML = html;
  });
}

// ============================================================================
// 12. JOBSHEET PDF KONVEKSI (STANDAR TECH PACK BRAND SPORTSWEAR BESAR)
// ============================================================================
function openOrderJobsheetPDF(orderId) {
  showToast('Menyiapkan Tech Pack & Jobsheet PDF...', 'info');
  callBackend('apiGetOrderDetails', orderId).then(function(res) {
    if (!res || !res.order) {
      showToast('Data PO tidak ditemukan.', 'error');
      return;
    }
    var ord = res.order;
    var items = res.items || [];
    var namesets = res.namesets || [];

    // Ambil foto utama dari item pertama yang memiliki foto
    var fDepan = '', fBelakang = '', fKerah = '', fBawah = '';
    for (var i = 0; i < items.length; i++) {
      if (!fDepan && items[i].fotoDepan) fDepan = items[i].fotoDepan;
      if (!fBelakang && items[i].fotoBelakang) fBelakang = items[i].fotoBelakang;
      if (!fKerah && items[i].fotoKerah) fKerah = items[i].fotoKerah;
      if (!fBawah && items[i].fotoBawah) fBawah = items[i].fotoBawah;
    }

    // Hitung Matriks Size x Lengan
    var sizeKeys = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL', 'ANAK', 'CUSTOM'];
    var matrix = { Pendek: {}, Panjang: {} };
    sizeKeys.forEach(function(sk) { matrix.Pendek[sk] = 0; matrix.Panjang[sk] = 0; });

    function mapSizeBucket(raw) {
      var s = String(raw || '').toUpperCase();
      if (s.indexOf('5XL') !== -1) return '5XL';
      if (s.indexOf('4XL') !== -1) return '4XL';
      if (s.indexOf('3XL') !== -1) return '3XL';
      if (s.indexOf('XXL') !== -1 || s.indexOf('2XL') !== -1) return 'XXL';
      if (s.indexOf('XL') !== -1) return 'XL';
      if (s.indexOf('XS') !== -1) return 'XS';
      if (s.indexOf('ANAK') !== -1) return 'ANAK';
      if (s.indexOf('CUSTOM') !== -1) return 'CUSTOM';
      if (/\bS\b/.test(s) || s.indexOf('S (') === 0) return 'S';
      if (/\bM\b/.test(s) || s.indexOf('M (') === 0) return 'M';
      if (/\bL\b/.test(s) || s.indexOf('L (') === 0) return 'L';
      return 'L';
    }

    var totalPendek = 0, totalPanjang = 0;
    for (var j = 0; j < items.length; j++) {
      var itm = items[j];
      var q = parseInt(itm.totalPcs, 10) || 1;
      var szRaw = (itm.sizeBreakdown && itm.sizeBreakdown.ukuran) ? itm.sizeBreakdown.ukuran : (itm.ukuran || 'L');
      var bucket = mapSizeBucket(szRaw);
      var slv = (String(itm.modelLengan || '').toLowerCase().indexOf('panjang') !== -1) ? 'Panjang' : 'Pendek';
      matrix[slv][bucket] = (matrix[slv][bucket] || 0) + q;
      if (slv === 'Panjang') totalPanjang += q;
      else totalPendek += q;
    }

    function renderTechPhoto(url, title) {
      return '<div style="border:1px solid #cbd5e1;border-radius:6px;background:#ffffff;overflow:hidden;display:flex;flex-direction:column;">' +
        '<div style="background:#f1f5f9;padding:4px 8px;font-size:9px;font-weight:800;letter-spacing:0.6px;color:#0f172a;border-bottom:1px solid #cbd5e1;text-transform:uppercase;">' + title + '</div>' +
        '<div style="height:175px;display:flex;align-items:center;justify-content:center;background:#ffffff;padding:6px;">' +
          (url ? '<img src="' + url + '" style="max-width:100%;max-height:100%;object-fit:contain;">' : '<span style="font-size:10px;color:#94a3b8;">NO IMAGE</span>') +
        '</div>' +
      '</div>';
    }

    // Gabungkan item identik untuk tabel spesifikasi BOM agar ringkas & jelas
    var specGroups = [];
    var specMap = {};
    for (var s = 0; s < items.length; s++) {
      var si = items[s];
      var sSize = (si.sizeBreakdown && si.sizeBreakdown.ukuran) ? si.sizeBreakdown.ukuran : (si.ukuran && si.ukuran !== '{}' ? si.ukuran : 'Standar');
      var sKey = [si.namaModel, si.materialKain || si.material, si.modelLengan, sSize, si.catatanItem || ''].join('|');
      if (!specMap[sKey]) {
        specMap[sKey] = {
          namaModel: si.namaModel || 'Jersey Custom',
          material: si.materialKain || si.material || 'Dryfit Milano',
          lengan: si.modelLengan || 'Pendek',
          kerah: si.modelKerah || 'Sesuai Foto',
          ukuran: sSize,
          qty: 0,
          catatan: si.catatanItem || '-'
        };
        specGroups.push(specMap[sKey]);
      }
      specMap[sKey].qty += (parseInt(si.totalPcs, 10) || 1);
    }

    var nowPrint = new Date().toLocaleString('id-ID');
    var isMakloonJs = (ord.tipeOrder === 'Makloon');
    var sheetHtml =
      '<div id="jobsheetPrintArea" style="font-family:\'Inter\',Arial,sans-serif;color:#0f172a;background:#fff;padding:16px;font-size:11px;line-height:1.4;">' +
        // TOP TECH PACK HEADER
        '<div style="background:#0f172a;color:#ffffff;padding:14px 18px;border-radius:8px;display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
          '<div>' +
            '<div style="font-size:9px;letter-spacing:1.8px;color:#38bdf8;font-weight:800;text-transform:uppercase;">ARTEES™ MANUFACTURING WORK ORDER</div>' +
            '<h2 style="margin:2px 0 0;font-size:18px;font-weight:900;letter-spacing:0.5px;color:#ffffff;">' + (isMakloonJs ? ('JOBSHEET MAKLOON SUBLIM • ' + String(ord.jenisPesanan || ord.sumberPesanan || 'PRINT + PRESS').toUpperCase()) : 'PRODUCTION TECH PACK & JOBSHEET KONVEKSI') + '</h2>' +
          '</div>' +
          '<div style="text-align:right;border-left:1px solid #334155;padding-left:16px;">' +
            '<div style="font-size:10px;color:#94a3b8;">NO. PO / ORDER</div>' +
            '<div style="font-size:16px;font-weight:900;color:#ffffff;letter-spacing:0.5px;">' + (ord.nomorOrder || ord.orderId) + '</div>' +
            ((isMakloonJs || ord.tipeOrder === 'Offline') && ord.akunToko && ord.akunToko !== '-' ? '<div style="font-size:11px;color:#38bdf8;font-weight:800;margin-top:2px;">PO: ' + ord.akunToko + '</div>' : '') +
          '</div>' +
        '</div>' +

        // METADATA BAR 6 KOLOM
        '<div style="display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:14px;">' +
          '<div style="border:1px solid #cbd5e1;border-radius:6px;padding:7px 9px;background:#f8fafc;">' +
            '<div style="font-size:8px;font-weight:800;color:#64748b;text-transform:uppercase;">Client / Tim</div>' +
            '<div style="font-size:12px;font-weight:800;color:#0f172a;">' + (ord.namaPelanggan || '-') + '</div>' +
          '</div>' +
          '<div style="border:1px solid #cbd5e1;border-radius:6px;padding:7px 9px;background:#f8fafc;">' +
            '<div style="font-size:8px;font-weight:800;color:#64748b;text-transform:uppercase;">Tgl Order</div>' +
            '<div style="font-size:11px;font-weight:700;">' + (ord.tanggalOrder || '-') + '</div>' +
          '</div>' +
          '<div style="border:1.5px solid #dc2626;border-radius:6px;padding:7px 9px;background:#fef2f2;">' +
            '<div style="font-size:8px;font-weight:800;color:#dc2626;text-transform:uppercase;">Target Deadline</div>' +
            '<div style="font-size:12px;font-weight:900;color:#dc2626;">' + (ord.deadline || '-') + '</div>' +
          '</div>' +
          '<div style="border:1px solid #cbd5e1;border-radius:6px;padding:7px 9px;background:#f8fafc;">' +
            '<div style="font-size:8px;font-weight:800;color:#64748b;text-transform:uppercase;">Paket Produksi</div>' +
            '<div style="font-size:11px;font-weight:700;">' + (ord.jenisPesanan || 'Full Order') + '</div>' +
          '</div>' +
          '<div style="border:1px solid #cbd5e1;border-radius:6px;padding:7px 9px;background:#f8fafc;">' +
            '<div style="font-size:8px;font-weight:800;color:#64748b;text-transform:uppercase;">Bahan Utama</div>' +
            '<div style="font-size:11px;font-weight:700;">' + (items[0] ? (items[0].materialKain || items[0].material || '-') : '-') + '</div>' +
          '</div>' +
          '<div style="border:1.5px solid #0f172a;border-radius:6px;padding:7px 9px;background:#0f172a;color:#fff;text-align:center;">' +
            '<div style="font-size:8px;font-weight:700;color:#94a3b8;text-transform:uppercase;">Total Qty</div>' +
            '<div style="font-size:15px;font-weight:900;">' + (ord.totalPcs || items.length) + ' PCS</div>' +
          '</div>' +
        '</div>' +

        // SECTION 01: VISUAL DESIGN REFERENCE (4 SISI)
        '<div style="margin-bottom:14px;">' +
          '<div style="font-size:10px;font-weight:900;letter-spacing:0.8px;color:#0f172a;border-bottom:2px solid #0f172a;padding-bottom:3px;margin-bottom:8px;text-transform:uppercase;">01. Visual Design Reference (Approved Artwork)</div>' +
          '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;">' +
            renderTechPhoto(fDepan, 'A. Front View (Depan)') +
            renderTechPhoto(fBelakang, 'B. Back View (Belakang)') +
            renderTechPhoto(fKerah, 'C. Collar Detail (Kerah)') +
            renderTechPhoto(fBawah, 'D. Bottom / Shorts (Bawah)') +
          '</div>' +
        '</div>' +

        // SECTION 02: SIZE BREAKDOWN MATRIX
        '<div style="margin-bottom:14px;">' +
          '<div style="font-size:10px;font-weight:900;letter-spacing:0.8px;color:#0f172a;border-bottom:2px solid #0f172a;padding-bottom:3px;margin-bottom:8px;text-transform:uppercase;">02. Production Size Matrix (Rekap Jumlah Per Ukuran & Lengan)</div>' +
          '<table style="width:100%;border-collapse:collapse;font-size:10px;text-align:center;">' +
            '<thead><tr style="background:#f1f5f9;font-weight:800;">' +
              '<th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">LENGAN / SIZE</th>' +
              sizeKeys.map(function(sk) { return '<th style="border:1px solid #cbd5e1;padding:5px;">' + sk + '</th>'; }).join('') +
              '<th style="border:1px solid #cbd5e1;padding:5px;background:#0f172a;color:#fff;">TOTAL</th>' +
            '</tr></thead>' +
            '<tbody>' +
              '<tr>' +
                '<td style="border:1px solid #cbd5e1;padding:5px;text-align:left;font-weight:700;">Lengan Pendek</td>' +
                sizeKeys.map(function(sk) { var v = matrix.Pendek[sk] || 0; return '<td style="border:1px solid #cbd5e1;padding:5px;' + (v > 0 ? 'font-weight:800;background:#eff6ff;' : 'color:#94a3b8;') + '">' + (v || '-') + '</td>'; }).join('') +
                '<td style="border:1px solid #cbd5e1;padding:5px;font-weight:800;background:#f8fafc;">' + totalPendek + '</td>' +
              '</tr>' +
              '<tr>' +
                '<td style="border:1px solid #cbd5e1;padding:5px;text-align:left;font-weight:700;">Lengan Panjang</td>' +
                sizeKeys.map(function(sk) { var v = matrix.Panjang[sk] || 0; return '<td style="border:1px solid #cbd5e1;padding:5px;' + (v > 0 ? 'font-weight:800;background:#eff6ff;' : 'color:#94a3b8;') + '">' + (v || '-') + '</td>'; }).join('') +
                '<td style="border:1px solid #cbd5e1;padding:5px;font-weight:800;background:#f8fafc;">' + totalPanjang + '</td>' +
              '</tr>' +
              '<tr style="background:#f8fafc;font-weight:900;">' +
                '<td style="border:1px solid #cbd5e1;padding:5px;text-align:left;">TOTAL PER SIZE</td>' +
                sizeKeys.map(function(sk) { var tot = (matrix.Pendek[sk] || 0) + (matrix.Panjang[sk] || 0); return '<td style="border:1px solid #cbd5e1;padding:5px;">' + (tot || 0) + '</td>'; }).join('') +
                '<td style="border:1px solid #cbd5e1;padding:5px;background:#0f172a;color:#fff;">' + (totalPendek + totalPanjang) + ' PCS</td>' +
              '</tr>' +
            '</tbody>' +
          '</table>' +
        '</div>' +

        // SECTION 03: GARMENT SPECIFICATION & SEWING NOTES
        '<div style="margin-bottom:14px;">' +
          '<div style="font-size:10px;font-weight:900;letter-spacing:0.8px;color:#0f172a;border-bottom:2px solid #0f172a;padding-bottom:3px;margin-bottom:8px;text-transform:uppercase;">03. Garment Specification & Sewing Notes (Instruksi Jahit)</div>' +
          '<table style="width:100%;border-collapse:collapse;font-size:10px;">' +
            '<thead><tr style="background:#f1f5f9;font-weight:800;">' +
              '<th style="border:1px solid #cbd5e1;padding:5px;width:28px;text-align:center;">NO</th>' +
              '<th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">MODEL / GARMENT</th>' +
              '<th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">MATERIAL KAIN</th>' +
              '<th style="border:1px solid #cbd5e1;padding:5px;text-align:center;">LENGAN</th>' +
              '<th style="border:1px solid #cbd5e1;padding:5px;text-align:center;">SIZE</th>' +
              '<th style="border:1px solid #cbd5e1;padding:5px;text-align:center;">QTY</th>' +
              '<th style="border:1px solid #cbd5e1;padding:5px;text-align:left;">CATATAN KHUSUS JAHIT / KONVEKSI</th>' +
            '</tr></thead>' +
            '<tbody>' +
              specGroups.map(function(sg, idx) {
                return '<tr style="page-break-inside:avoid;">' +
                  '<td style="border:1px solid #cbd5e1;padding:5px;text-align:center;">' + (idx + 1) + '</td>' +
                  '<td style="border:1px solid #cbd5e1;padding:5px;font-weight:700;">' + sg.namaModel + '</td>' +
                  '<td style="border:1px solid #cbd5e1;padding:5px;">' + sg.material + '</td>' +
                  '<td style="border:1px solid #cbd5e1;padding:5px;text-align:center;">' + sg.lengan + '</td>' +
                  '<td style="border:1px solid #cbd5e1;padding:5px;text-align:center;font-weight:700;">' + sg.ukuran + '</td>' +
                  '<td style="border:1px solid #cbd5e1;padding:5px;text-align:center;font-weight:800;">' + sg.qty + ' PCS</td>' +
                  '<td style="border:1px solid #cbd5e1;padding:5px;background:#fefce8;font-weight:600;">' + sg.catatan + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody>' +
          '</table>' +
          (ord.catatan && ord.catatan !== '-' ?
            '<div style="margin-top:8px;background:#fef9c3;border:1px solid #facc15;border-radius:6px;padding:7px 10px;font-size:10px;">' +
              '<strong style="color:#854d0e;text-transform:uppercase;">⚠ Catatan Umum PO:</strong> ' + ord.catatan +
            '</div>' : ''
          ) +
        '</div>' +

        // SECTION 04: CHECKLIST KOMPONEN MAKLOON (KHUSUS MAKLOON) ATAU ROSTER NAMESET
        (isMakloonJs ? (function() {
          var defComps = ['Badan Depan', 'Belakang', 'Tangan', 'Kerah', 'Aplikasi'];
          var rawKomp = (items[0] && items[0].catatanItem) ? items[0].catatanItem : (ord.catatan || '');
          var km = String(rawKomp).match(/\[Komponen:\s*([^\]]+)\]/i);
          var listKomps = km ? km[1].split(',').map(function(s) { return s.trim(); }).filter(Boolean) : defComps;
          if (!listKomps.length) listKomps = defComps;
          return '<div style="margin-bottom:14px;">' +
            '<div style="font-size:10px;font-weight:900;letter-spacing:0.8px;color:#0f172a;border-bottom:2px solid #0f172a;padding-bottom:3px;margin-bottom:8px;text-transform:uppercase;">04. Checklist Komponen Makloon (Print &amp; QC)</div>' +
            '<table style="width:100%;border-collapse:collapse;font-size:10px;text-align:center;">' +
              '<thead><tr style="background:#f1f5f9;font-weight:800;">' +
                '<th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">KOMPONEN POLA</th>' +
                '<th style="border:1px solid #cbd5e1;padding:6px;width:120px;">CUTTING</th>' +
                '<th style="border:1px solid #cbd5e1;padding:6px;width:120px;">PRINT / SUBLIM</th>' +
                '<th style="border:1px solid #cbd5e1;padding:6px;width:120px;">QC / PRESS</th>' +
                '<th style="border:1px solid #cbd5e1;padding:6px;text-align:left;">KETERANGAN</th>' +
              '</tr></thead>' +
              '<tbody>' +
                listKomps.map(function(cp) {
                  return '<tr>' +
                    '<td style="border:1px solid #cbd5e1;padding:6px;text-align:left;font-weight:700;">' + cp + '</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:6px;">[ &nbsp; ] OK</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:6px;">[ &nbsp; ] OK</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:6px;">[ &nbsp; ] OK</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:6px;"></td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>';
        })() : '') +
        (namesets.length > 0 ?
          '<div style="margin-bottom:16px;">' +
            '<div style="font-size:10px;font-weight:900;letter-spacing:0.8px;color:#0f172a;border-bottom:2px solid #0f172a;padding-bottom:3px;margin-bottom:8px;text-transform:uppercase;">04. Roster / Nameset Schedule & Checklist Konveksi (' + namesets.length + ' Baris)</div>' +
            '<table style="width:100%;border-collapse:collapse;font-size:10px;">' +
              '<thead><tr style="background:#f1f5f9;font-weight:800;">' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:center;width:28px;">NO</th>' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:left;">NAMA DI BAJU</th>' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:center;width:55px;">NO. PGG</th>' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:center;">SIZE</th>' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:left;">KETERANGAN</th>' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:center;width:45px;">CUT</th>' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:center;width:45px;">JAHIT</th>' +
                '<th style="border:1px solid #cbd5e1;padding:4px;text-align:center;width:45px;">QC</th>' +
              '</tr></thead>' +
              '<tbody>' +
                namesets.map(function(ns, nIdx) {
                  var ketClean = String(ns.keterangan || '-').replace(/\[[SQP]:OK\]/g, '').trim() || '-';
                  return '<tr style="page-break-inside:avoid;">' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;text-align:center;">' + (nIdx + 1) + '</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;font-weight:700;">' + (ns.namaPemain || '-') + '</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;text-align:center;font-weight:800;">' + (ns.nomorPunggung || '-') + '</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;text-align:center;">' + (ns.ukuran || '-') + '</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;">' + ketClean + '</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;text-align:center;">☐</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;text-align:center;">☐</td>' +
                    '<td style="border:1px solid #cbd5e1;padding:4px;text-align:center;">☐</td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' : ''
        ) +

        // SECTION 05: QUALITY SIGN-OFF
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-top:18px;padding-top:10px;border-top:1px dashed #94a3b8;text-align:center;font-size:10px;page-break-inside:avoid;">' +
          '<div><div style="color:#64748b;margin-bottom:38px;">Prepared By (Admin / PPIC)</div><div style="border-top:1px solid #0f172a;padding-top:4px;font-weight:700;">( ............................ )</div></div>' +
          '<div><div style="color:#64748b;margin-bottom:38px;">QC Press / Sublimasi</div><div style="border-top:1px solid #0f172a;padding-top:4px;font-weight:700;">( ............................ )</div></div>' +
          '<div><div style="color:#64748b;margin-bottom:38px;">Mitra Konveksi / Penjahit</div><div style="border-top:1px solid #0f172a;padding-top:4px;font-weight:700;">( ............................ )</div></div>' +
        '</div>' +
        '<div style="margin-top:10px;font-size:8px;color:#94a3b8;text-align:right;">ARTEES™ Production Tech Pack • Dicetak: ' + nowPrint + '</div>' +
      '</div>';

    var modalContent =
      '<div class="modal-card" style="max-width:960px;">' +
        '<div class="modal-header">' +
          '<div>' +
            '<h3 style="margin:0;">📄 Preview Jobsheet PDF: ' + (ord.nomorOrder || ord.orderId) + '</h3>' +
            '<small style="color:var(--text-muted);">Standar Tech Pack Garment • Klik Simpan PDF untuk mengunduh & bagikan ke WhatsApp Konveksi</small>' +
          '</div>' +
          '<div style="display:flex;gap:8px;align-items:center;">' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="printJobsheetWindow(\'' + (ord.nomorOrder || ord.orderId) + '\')">💾 Simpan PDF / Cetak</button>' +
            '<button type="button" class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="modal-body" style="background:#e2e8f0;padding:16px;max-height:78vh;overflow-y:auto;">' +
          '<div style="max-width:820px;margin:0 auto;box-shadow:0 4px 18px rgba(0,0,0,0.12);border-radius:8px;overflow:hidden;">' +
            sheetHtml +
          '</div>' +
        '</div>' +
      '</div>';

    openModal(modalContent);
  });
}

function printJobsheetWindow(noPO) {
  var area = document.getElementById('jobsheetPrintArea');
  if (!area) return;
  var win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    window.print();
    return;
  }
  win.document.write(
    '<!DOCTYPE html><html><head><title>Jobsheet_' + (noPO || 'PO') + '</title>' +
    '<style>@page{size:A4;margin:8mm;} body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style>' +
    '</head><body>' + area.outerHTML +
    '<script>window.onload=function(){setTimeout(function(){window.print();},400);};<\/script>' +
    '</body></html>'
  );
  win.document.close();
}

// ============================================================================
// 13. PUSAT INVOICE & TAGIHAN TERPADU (PELANGGAN, KONVEKSI, SUPPLIER)
// ============================================================================
window.invoicesHubTab = 'customer';
window.invHubPageState = window.invHubPageState || { page: 1, pageSize: 25 };

function loadInvoicesHubView(container, silent) {
  if (!container) return Promise.resolve();
  if (!getStagePermissions().canSeeFinance) {
    container.innerHTML = '<div class="content-card"><p style="padding:24px;color:#dc2626;font-weight:600;">Akses ditolak: Pusat Invoice hanya untuk Owner & Admin.</p></div>';
    return Promise.resolve();
  }
  var isSilent = !!(silent && document.getElementById('invHubTableBox'));

  if (!isSilent) {
    container.innerHTML =
    '<div class="metrics-grid" id="invHubMetrics" style="margin-bottom:16px;">' +
      '<div class="metric-card"><div class="metric-title">Memuat ringkasan invoice...</div></div>' +
    '</div>' +
    '<div class="content-card">' +
      '<div class="card-header" style="flex-wrap:wrap;gap:10px;">' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
          '<button class="btn ' + (window.invoicesHubTab === 'customer' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="window.invoicesHubTab=\'customer\';renderInvoicesHubContent(true)">🧾 Invoice Pelanggan (Order)</button>' +
          '<button class="btn ' + (window.invoicesHubTab === 'makloon' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="window.invoicesHubTab=\'makloon\';renderInvoicesHubContent(true)">🖨️ Invoice Makloon (Print &amp; Press)</button>' +
          '<button class="btn ' + (window.invoicesHubTab === 'konveksi' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="window.invoicesHubTab=\'konveksi\';renderInvoicesHubContent(true)">🧵 Invoice Jahit Konveksi</button>' +
          '<button class="btn ' + (window.invoicesHubTab === 'supplier' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" onclick="window.invoicesHubTab=\'supplier\';renderInvoicesHubContent(true)">📦 Tagihan PO Supplier</button>' +
        '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
          '<input type="text" id="invHubSearch" class="input-control search-input" style="min-width:200px;" placeholder="Cari No. Invoice / Pelanggan..." oninput="renderInvoicesHubContent(true)">' +
          '<select id="invHubStatusFilter" class="select-control" style="font-size:12px;" onchange="renderInvoicesHubContent(true)">' +
            '<option value="all">Semua Status</option>' +
            '<option value="unpaid">Belum Lunas / DP</option>' +
            '<option value="paid">Lunas</option>' +
          '</select>' +
          '<button class="btn btn-primary btn-sm" onclick="openMakloonModal()">+ Invoice Makloon</button>' +
        '</div>' +
      '</div>' +
      '<div class="table-responsive" id="invHubTableBox" style="padding:12px 16px;">' +
        '<p style="color:var(--text-muted);">Memuat seluruh data invoice...</p>' +
      '</div>' +
    '</div>';
  }

  if (window.pendingInvoiceFilter) {
    var pf = window.pendingInvoiceFilter;
    window.pendingInvoiceFilter = null;
    var sInp = document.getElementById('invHubSearch');
    var stSel = document.getElementById('invHubStatusFilter');
    if (sInp && pf.q) sInp.value = pf.q;
    if (stSel && pf.status) stSel.value = pf.status;
  }

  return Promise.all([
    callBackend('apiGetOrders', { pageSize: 100 }),
    callBackend('apiGetSuratJalanData', { summaryOnly: true }),
    callBackend('apiGetPurchasing', {}),
    callBackend('apiGetMakloonInvoices', '')
  ]).then(function(results) {
    var ordRes = results[0] || {};
    var sjRes = results[1] || {};
    var poRes = results[2] || {};
    var mklRes = results[3] || [];

    window.cachedInvOrders = (ordRes.items || []).filter(function(o) { return o.statusOrder !== 'Dibatalkan'; });
    window.cachedInvKonveksi = sjRes.weeklyInvoices || [];
    window.cachedInvPO = poRes.items || poRes || [];
    if (!Array.isArray(window.cachedInvPO)) window.cachedInvPO = [];
    window.cachedInvMakloon = Array.isArray(mklRes) ? mklRes : [];

    // Hitung KPI
    var piutangCust = 0, cntCustUnpaid = 0;
    window.cachedInvOrders.forEach(function(o) {
      var sisa = parseFloat(o.sisaTagihan) || 0;
      if (sisa > 0 || o.statusBayar !== 'Lunas') {
        piutangCust += sisa;
        cntCustUnpaid++;
      }
    });

    var omzetMakloon = 0, piutangMakloon = 0, meterMakloon = 0;
    window.cachedInvMakloon.forEach(function(m) {
      omzetMakloon += (parseFloat(m.totalTagihan) || 0);
      piutangMakloon += (parseFloat(m.sisaTagihan) || 0);
      meterMakloon += (parseFloat(m.totalMeter) || 0);
    });

    var hutangKnv = 0, cntKnvUnpaid = 0;
    window.cachedInvKonveksi.forEach(function(w) {
      if (!w.isLunas) {
        hutangKnv += (parseFloat(w.totalTagihan) || 0);
        cntKnvUnpaid++;
      }
    });

    var hutangPO = 0, cntPoUnpaid = 0;
    window.cachedInvPO.forEach(function(p) {
      var st = String(p.statusBayar || '').toLowerCase();
      if (st !== 'lunas') {
        hutangPO += (parseFloat(p.totalNilai) || 0);
        cntPoUnpaid++;
      }
    });

    var mBox = document.getElementById('invHubMetrics');
    if (mBox) {
      mBox.innerHTML =
        '<div class="metric-card" onclick="window.invoicesHubTab=\'customer\';renderInvoicesHubContent()" style="cursor:pointer;">' +
          '<div class="metric-card-header"><div class="metric-icon-box purple">🧾</div><span class="badge-trend">' + cntCustUnpaid + ' Belum Lunas</span></div>' +
          '<div class="metric-title">Piutang Invoice Pelanggan</div>' +
          '<div class="metric-value" style="color:' + (piutangCust > 0 ? '#dc2626' : '#16a34a') + ';">Rp ' + piutangCust.toLocaleString('id-ID') + '</div>' +
        '</div>' +
        '<div class="metric-card" onclick="window.invoicesHubTab=\'makloon\';renderInvoicesHubContent()" style="cursor:pointer;">' +
          '<div class="metric-card-header"><div class="metric-icon-box green">🖨️</div><span class="badge-trend" style="background:#dcfce7;color:#15803d;">' + (Math.round(meterMakloon * 1000) / 1000) + ' Meter</span></div>' +
          '<div class="metric-title">Omzet Makloon (Print &amp; Press)</div>' +
          '<div class="metric-value" style="color:#0f766e;">Rp ' + omzetMakloon.toLocaleString('id-ID') + '</div>' +
          '<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">Piutang Makloon: Rp ' + piutangMakloon.toLocaleString('id-ID') + '</div>' +
        '</div>' +
        '<div class="metric-card" onclick="window.invoicesHubTab=\'konveksi\';renderInvoicesHubContent()" style="cursor:pointer;">' +
          '<div class="metric-card-header"><div class="metric-icon-box orange">🧵</div><span class="badge-trend" style="background:#ffedd5;color:#c2410c;">' + cntKnvUnpaid + ' Minggu Belum Lunas</span></div>' +
          '<div class="metric-title">Tagihan Jahit Konveksi</div>' +
          '<div class="metric-value">Rp ' + hutangKnv.toLocaleString('id-ID') + '</div>' +
        '</div>' +
        '<div class="metric-card" onclick="window.invoicesHubTab=\'supplier\';renderInvoicesHubContent()" style="cursor:pointer;">' +
          '<div class="metric-card-header"><div class="metric-icon-box green">📦</div><span class="badge-trend" style="background:#fee2e2;color:#dc2626;">' + cntPoUnpaid + ' PO Belum Lunas</span></div>' +
          '<div class="metric-title">Tagihan PO Supplier</div>' +
          '<div class="metric-value">Rp ' + hutangPO.toLocaleString('id-ID') + '</div>' +
        '</div>';
    }

    renderInvoicesHubContent();
  });
}

function renderInvoicesHubContent(resetPage) {
  var box = document.getElementById('invHubTableBox');
  if (!box) return;
  if (!window.invHubPageState) window.invHubPageState = { page: 1, pageSize: 25 };
  if (resetPage) window.invHubPageState.page = 1;

  // Update active tab button classes
  var card = box.closest('.content-card');
  if (card) {
    var btns = card.querySelectorAll('.card-header button');
    if (btns[0]) btns[0].className = 'btn ' + (window.invoicesHubTab === 'customer' ? 'btn-primary' : 'btn-secondary') + ' btn-sm';
    if (btns[1]) btns[1].className = 'btn ' + (window.invoicesHubTab === 'makloon' ? 'btn-primary' : 'btn-secondary') + ' btn-sm';
    if (btns[2]) btns[2].className = 'btn ' + (window.invoicesHubTab === 'konveksi' ? 'btn-primary' : 'btn-secondary') + ' btn-sm';
    if (btns[3]) btns[3].className = 'btn ' + (window.invoicesHubTab === 'supplier' ? 'btn-primary' : 'btn-secondary') + ' btn-sm';
  }

  var q = (document.getElementById('invHubSearch') ? document.getElementById('invHubSearch').value : '').toLowerCase().trim();
  var stFilter = document.getElementById('invHubStatusFilter') ? document.getElementById('invHubStatusFilter').value : 'all';

  if (window.invoicesHubTab === 'customer') {
    var list = (window.cachedInvOrders || []).filter(function(o) {
      if (q && (o.nomorOrder || '').toLowerCase().indexOf(q) === -1 && (o.namaPelanggan || '').toLowerCase().indexOf(q) === -1) return false;
      var isPaid = (o.statusBayar === 'Lunas' && (parseFloat(o.sisaTagihan) || 0) <= 0);
      if (stFilter === 'unpaid' && isPaid) return false;
      if (stFilter === 'paid' && !isPaid) return false;
      return true;
    });

    if (list.length === 0) {
      box.innerHTML = '<p style="padding:20px;color:var(--text-muted);text-align:center;">Tidak ada invoice pelanggan yang cocok.</p>';
      return;
    }

    var cSlice = getClientPageSlice(list, window.invHubPageState);
    var html = '<table class="data-table"><thead><tr>' +
      '<th>No. Order / Invoice</th><th>Tgl & Deadline</th><th>Pelanggan</th><th>Tipe</th><th>Total Tagihan</th><th>Sisa Tagihan</th><th>Status</th><th>Aksi</th>' +
    '</tr></thead><tbody>';

    cSlice.pageItems.forEach(function(o) {
      var sisa = parseFloat(o.sisaTagihan) || 0;
      html += '<tr>' +
        '<td class="cell-highlight">' + o.nomorOrder + '</td>' +
        '<td>' + (o.tanggalOrder || '-') + '<br><small style="color:#dc2626;">DL: ' + (o.deadline || '-') + '</small></td>' +
        '<td><strong>' + o.namaPelanggan + '</strong><br><small>' + (o.nomorWa || '-') + '</small></td>' +
        '<td><span class="status-pill neutral">' + (o.tipeOrder || 'Online') + '</span></td>' +
        '<td>Rp ' + (parseFloat(o.totalTagihan) || 0).toLocaleString('id-ID') + '</td>' +
        '<td style="font-weight:700;color:' + (sisa > 0 ? '#dc2626' : '#16a34a') + ';">Rp ' + sisa.toLocaleString('id-ID') + '</td>' +
        '<td><span class="status-pill ' + (o.statusBayar === 'Lunas' ? 'success' : 'neutral') + '">' + o.statusBayar + '</span></td>' +
        '<td><div style="display:flex;gap:4px;flex-wrap:wrap;">' +
          (sisa > 0 ? '<button class="btn btn-primary btn-sm" onclick="openPaymentModal(\'' + o.orderId + '\', \'' + o.nomorOrder + '\', ' + sisa + ')">Bayar</button>' : '') +
          '<button class="btn btn-secondary btn-sm" style="color:#0f766e;font-weight:700;" onclick="openCustomerInvoicePDF(\'' + o.orderId + '\')">🧾 Invoice PDF</button>' +
        '</div></td>' +
      '</tr>';
    });
    html += '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'invHub',
        page: cSlice.page,
        pageSize: cSlice.pageSize,
        totalItems: cSlice.totalItems,
        totalPages: cSlice.totalPages,
        onChange: function(p, sz) {
          window.invHubPageState.page = p;
          window.invHubPageState.pageSize = sz;
          renderInvoicesHubContent(false);
        }
      });
    box.innerHTML = html;
  } else if (window.invoicesHubTab === 'makloon') {
    var mList = (window.cachedInvMakloon || []).filter(function(m) {
      if (q && (m.nomorInvoice || '').toLowerCase().indexOf(q) === -1 && (m.klien || '').toLowerCase().indexOf(q) === -1 && (m.layanan || '').toLowerCase().indexOf(q) === -1) return false;
      var isPaid = (m.statusBayar === 'Lunas' && (parseFloat(m.sisaTagihan) || 0) <= 0);
      if (stFilter === 'unpaid' && isPaid) return false;
      if (stFilter === 'paid' && !isPaid) return false;
      return true;
    });

    if (mList.length === 0) {
      box.innerHTML =
        '<div style="padding:28px;text-align:center;">' +
          '<p style="color:var(--text-muted);margin-bottom:12px;">Belum ada Invoice Makloon (Print Saja / Print + Press).</p>' +
          '<button class="btn btn-primary btn-sm" onclick="openMakloonModal()">+ Buat Invoice Makloon Pertama</button>' +
        '</div>';
      return;
    }

    var mSlice = getClientPageSlice(mList, window.invHubPageState);
    var mHtml = '<table class="data-table"><thead><tr>' +
      '<th>No. Invoice</th><th>Tanggal</th><th>Klien Makloon</th><th>Nama PO</th><th>Layanan</th><th>Total Meter</th><th>Total Tagihan</th><th>Sisa Tagihan</th><th>Status</th><th>Aksi</th>' +
    '</tr></thead><tbody>';

    mSlice.pageItems.forEach(function(m) {
      var sisa = parseFloat(m.sisaTagihan) || 0;
      mHtml += '<tr>' +
        '<td class="cell-highlight">' + m.nomorInvoice + '</td>' +
        '<td>' + m.tanggal + '</td>' +
        '<td><strong>' + m.klien + '</strong><br><small style="color:var(--text-muted);">' + (m.noWa || '-') + '</small></td>' +
        '<td><strong>' + (m.namaPo || '-') + '</strong></td>' +
        '<td><span class="status-pill sublim">' + m.layanan + '</span></td>' +
        '<td><strong>' + m.totalMeter + ' m</strong></td>' +
        '<td>Rp ' + (m.totalTagihan || 0).toLocaleString('id-ID') + '</td>' +
        '<td style="font-weight:700;color:' + (sisa > 0 ? '#dc2626' : '#16a34a') + ';">Rp ' + sisa.toLocaleString('id-ID') + '</td>' +
        '<td><span class="status-pill ' + (m.statusBayar === 'Lunas' ? 'success' : 'neutral') + '">' + m.statusBayar + '</span></td>' +
        '<td><div style="display:flex;gap:4px;flex-wrap:wrap;">' +
          '<button class="btn btn-secondary btn-sm" style="color:#0f766e;font-weight:700;" onclick="openMakloonInvoicePrint(\'' + m.makloonId + '\')">🖨️ Invoice</button>' +
          (sisa > 0 ? '<button class="btn btn-primary btn-sm" onclick="openMakloonPayModal(\'' + m.makloonId + '\')">Bayar</button>' : '') +
          '<button class="btn btn-secondary btn-sm" style="color:#2563eb;" onclick="openMakloonModal(\'' + m.makloonId + '\')">Edit</button>' +
          '<button class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="handleDeleteMakloon(\'' + m.makloonId + '\', \'' + m.nomorInvoice + '\')">Hapus</button>' +
        '</div></td>' +
      '</tr>';
    });
    mHtml += '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'invHub',
        page: mSlice.page,
        pageSize: mSlice.pageSize,
        totalItems: mSlice.totalItems,
        totalPages: mSlice.totalPages,
        onChange: function(p, sz) {
          window.invHubPageState.page = p;
          window.invHubPageState.pageSize = sz;
          renderInvoicesHubContent(false);
        }
      });
    box.innerHTML = mHtml;
  } else if (window.invoicesHubTab === 'konveksi') {
    var kList = (window.cachedInvKonveksi || []).filter(function(w) {
      if (q && (w.namaKonveksi || '').toLowerCase().indexOf(q) === -1 && (w.periodeLabel || '').toLowerCase().indexOf(q) === -1) return false;
      if (stFilter === 'unpaid' && w.isLunas) return false;
      if (stFilter === 'paid' && !w.isLunas) return false;
      return true;
    });

    if (kList.length === 0) {
      box.innerHTML = '<p style="padding:20px;color:var(--text-muted);text-align:center;">Tidak ada invoice jahit konveksi yang cocok.</p>';
      return;
    }

    var kSlice = getClientPageSlice(kList, window.invHubPageState);
    var kHtml = '<table class="data-table"><thead><tr>' +
      '<th>Mitra Konveksi</th><th>Periode Mingguan</th><th>Total PCS</th><th>Total Tagihan Jahit</th><th>Status</th><th>Aksi</th>' +
    '</tr></thead><tbody>';

    kSlice.pageItems.forEach(function(w) {
      kHtml += '<tr>' +
        '<td><strong>' + w.namaKonveksi + '</strong></td>' +
        '<td>' + (w.periodeLabel || w.mingguKey) + '</td>' +
        '<td><strong>' + (w.totalPcs || 0) + ' PCS</strong></td>' +
        '<td style="font-weight:700;">Rp ' + (parseFloat(w.totalTagihan) || 0).toLocaleString('id-ID') + '</td>' +
        '<td><span class="status-pill ' + (w.isLunas ? 'success' : 'neutral') + '">' + (w.isLunas ? 'LUNAS' : 'BELUM BAYAR') + '</span></td>' +
        '<td><button class="btn btn-secondary btn-sm" onclick="window.suratJalanActiveTab=\'invoice\';switchTab(\'suratJalan\')">Buka di Surat Jalan →</button></td>' +
      '</tr>';
    });
    kHtml += '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'invHub',
        page: kSlice.page,
        pageSize: kSlice.pageSize,
        totalItems: kSlice.totalItems,
        totalPages: kSlice.totalPages,
        onChange: function(p, sz) {
          window.invHubPageState.page = p;
          window.invHubPageState.pageSize = sz;
          renderInvoicesHubContent(false);
        }
      });
    box.innerHTML = kHtml;
  } else {
    var pList = (window.cachedInvPO || []).filter(function(p) {
      if (q && (p.nomorPO || '').toLowerCase().indexOf(q) === -1 && (p.namaSupplier || '').toLowerCase().indexOf(q) === -1) return false;
      var isPaid = (String(p.statusBayar || '').toLowerCase() === 'lunas');
      if (stFilter === 'unpaid' && isPaid) return false;
      if (stFilter === 'paid' && !isPaid) return false;
      return true;
    });

    if (pList.length === 0) {
      box.innerHTML = '<p style="padding:20px;color:var(--text-muted);text-align:center;">Tidak ada tagihan PO supplier yang cocok.</p>';
      return;
    }

    var pSlice = getClientPageSlice(pList, window.invHubPageState);
    var pHtml = '<table class="data-table"><thead><tr>' +
      '<th>No. PO</th><th>Tanggal</th><th>Supplier</th><th>Total Nilai PO</th><th>Status Bayar</th><th>Aksi</th>' +
    '</tr></thead><tbody>';

    pSlice.pageItems.forEach(function(p) {
      var isPaid = (String(p.statusBayar || '').toLowerCase() === 'lunas');
      pHtml += '<tr>' +
        '<td class="cell-highlight">' + (p.nomorPO || p.poId) + '</td>' +
        '<td>' + (p.tanggal || '-') + '</td>' +
        '<td><strong>' + (p.namaSupplier || '-') + '</strong></td>' +
        '<td style="font-weight:700;">Rp ' + (parseFloat(p.totalNilai) || 0).toLocaleString('id-ID') + '</td>' +
        '<td><span class="status-pill ' + (isPaid ? 'success' : 'neutral') + '">' + (p.statusBayar || 'Belum Bayar') + '</span></td>' +
        '<td><button class="btn btn-secondary btn-sm" onclick="switchTab(\'purchasing\')">Kelola di Purchasing →</button></td>' +
      '</tr>';
    });
    pHtml += '</tbody></table>' +
      buildArteesPaginationHtml({
        key: 'invHub',
        page: pSlice.page,
        pageSize: pSlice.pageSize,
        totalItems: pSlice.totalItems,
        totalPages: pSlice.totalPages,
        onChange: function(p, sz) {
          window.invHubPageState.page = p;
          window.invHubPageState.pageSize = sz;
          renderInvoicesHubContent(false);
        }
      });
    box.innerHTML = pHtml;
  }
}

function openMakloonModal(makloonId) {
  var existing = makloonId ? (window.cachedInvMakloon || []).find(function(x) { return x.makloonId === makloonId; }) : null;
  var todayStr = new Date().toISOString().slice(0, 10);
  window.currentMakloonItems = (existing && existing.items && existing.items.length > 0)
    ? JSON.parse(JSON.stringify(existing.items))
    : [{ layanan: 'Print + Press', deskripsi: '', meter: 1, hargaPerMeter: 25000 }];

  var html =
    '<div class="modal-card" style="max-width:740px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>' + (existing ? ('Edit Invoice Makloon: ' + existing.nomorInvoice) : '🖨️ Buat Invoice Makloon (Print &amp; Press)') + '</h3>' +
        '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<form onsubmit="handleSaveMakloon(event, \'' + (makloonId || '') + '\')">' +
          '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px;">' +
            '<div><label style="font-size:12px;font-weight:600;">Nama Klien / Brand *</label><input type="text" id="mklKlien" class="input-control" style="width:100%;" required value="' + (existing ? String(existing.klien).replace(/"/g, '&quot;') : '') + '" placeholder="Contoh: Tim Futsal Garuda"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Nama PO</label><input type="text" id="mklNamaPo" class="input-control" style="width:100%;" value="' + (existing && existing.namaPo && existing.namaPo !== '-' ? String(existing.namaPo).replace(/"/g, '&quot;') : '') + '" placeholder="Contoh: PO Jersey Home"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">No. WhatsApp</label><input type="text" id="mklNoWa" class="input-control" style="width:100%;" value="' + (existing ? String(existing.noWa || '').replace(/"/g, '&quot;') : '') + '" placeholder="0812xxxx"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Tanggal Invoice *</label><input type="date" id="mklTanggal" class="input-control" style="width:100%;" required value="' + (existing ? existing.tanggal : todayStr) + '"></div>' +
            '<div><label style="font-size:12px;font-weight:600;">Metode Bayar</label><select id="mklMetode" class="select-control" style="width:100%;"><option value="Transfer"' + (existing && existing.metodeBayar === 'Transfer' ? ' selected' : '') + '>Transfer Bank</option><option value="Tunai"' + (existing && existing.metodeBayar === 'Tunai' ? ' selected' : '') + '>Tunai / Cash</option><option value="QRIS"' + (existing && existing.metodeBayar === 'QRIS' ? ' selected' : '') + '>QRIS</option></select></div>' +
          '</div>' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">' +
            '<strong style="font-size:12px;">Rincian Item Cetak (Hitungan per Meter)</strong>' +
            '<button type="button" class="btn btn-secondary btn-sm" onclick="addMakloonItemRow()">+ Tambah Baris</button>' +
          '</div>' +
          '<div id="mklItemsBox" style="max-height:220px;overflow-y:auto;margin-bottom:12px;"></div>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;background:#f8fafc;padding:10px 12px;border-radius:10px;border:1px solid var(--border);margin-bottom:12px;">' +
            '<div>' +
              '<label style="font-size:12px;font-weight:600;">Pembayaran Awal (Rp)</label>' +
              '<input type="number" id="mklBayarAwal" class="input-control" style="width:100%;" min="0" value="' + (existing ? existing.totalBayar : 0) + '"' + (existing ? ' disabled title="Gunakan tombol Bayar di tabel untuk menambah pembayaran"' : '') + '>' +
            '</div>' +
            '<div style="text-align:right;">' +
              '<div style="font-size:12px;color:var(--text-muted);">Total Meter: <strong id="mklTotMeter">0 m</strong></div>' +
              '<div style="font-size:18px;font-weight:800;color:var(--primary);margin-top:2px;">Total: <span id="mklTotTagihan">Rp 0</span></div>' +
            '</div>' +
          '</div>' +
          '<div style="margin-bottom:10px;">' +
            '<label style="font-size:12px;font-weight:600;">Catatan</label>' +
            '<input type="text" id="mklCatatan" class="input-control" style="width:100%;" value="' + (existing ? String(existing.catatan || '').replace(/"/g, '&quot;') : '') + '" placeholder="Catatan opsional (mis: file siap print, lebar 160cm)">' +
          '</div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;">' +
            '<button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
            '<button type="submit" class="btn btn-primary" id="btnSaveMakloon">Simpan Invoice Makloon</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
  renderMakloonItemRows();
}

function renderMakloonItemRows() {
  var box = document.getElementById('mklItemsBox');
  if (!box) return;
  var items = window.currentMakloonItems || [];
  var html = '<table class="data-table"><thead><tr><th>Layanan</th><th>Deskripsi File / Kain</th><th>Meter (m)</th><th>Harga / m (Rp)</th><th>Subtotal</th><th></th></tr></thead><tbody>';
  items.forEach(function(it, idx) {
    var sub = Math.round((parseFloat(it.meter) || 0) * (parseFloat(it.hargaPerMeter) || 0));
    html += '<tr>' +
      '<td><select class="select-control" style="font-size:12px;padding:4px 6px;" onchange="updateMakloonItem(' + idx + ', \'layanan\', this.value)"><option value="Print + Press"' + (it.layanan === 'Print + Press' ? ' selected' : '') + '>Print + Press</option><option value="Print Saja"' + (it.layanan === 'Print Saja' ? ' selected' : '') + '>Print Saja</option></select></td>' +
      '<td><input type="text" class="input-control" style="font-size:12px;padding:4px 6px;width:155px;" value="' + String(it.deskripsi || '').replace(/"/g, '&quot;') + '" placeholder="File motif / jenis kain" oninput="updateMakloonItem(' + idx + ', \'deskripsi\', this.value)"></td>' +
      '<td><input type="number" step="0.001" min="0.001" class="input-control" style="font-size:12px;padding:4px 6px;width:78px;" value="' + it.meter + '" oninput="updateMakloonItem(' + idx + ', \'meter\', this.value)"></td>' +
      '<td><input type="number" step="1" min="0" class="input-control" style="font-size:12px;padding:4px 6px;width:95px;" value="' + it.hargaPerMeter + '" oninput="updateMakloonItem(' + idx + ', \'hargaPerMeter\', this.value)"></td>' +
      '<td style="font-weight:700;font-size:12px;" id="mklSub_' + idx + '">Rp ' + sub.toLocaleString('id-ID') + '</td>' +
      '<td>' + (items.length > 1 ? '<button type="button" class="btn btn-secondary btn-sm" style="color:#dc2626;" onclick="removeMakloonItemRow(' + idx + ')">✕</button>' : '') + '</td>' +
    '</tr>';
  });
  html += '</tbody></table>';
  box.innerHTML = html;
  recalcMakloonTotals();
}

function addMakloonItemRow() {
  window.currentMakloonItems.push({ layanan: 'Print + Press', deskripsi: '', meter: 1, hargaPerMeter: 25000 });
  renderMakloonItemRows();
}

function removeMakloonItemRow(idx) {
  window.currentMakloonItems.splice(idx, 1);
  renderMakloonItemRows();
}

function updateMakloonItem(idx, key, val) {
  var it = window.currentMakloonItems[idx];
  if (!it) return;
  it[key] = (key === 'meter' || key === 'hargaPerMeter') ? (parseFloat(val) || 0) : val;
  var subEl = document.getElementById('mklSub_' + idx);
  if (subEl) subEl.textContent = 'Rp ' + Math.round((parseFloat(it.meter) || 0) * (parseFloat(it.hargaPerMeter) || 0)).toLocaleString('id-ID');
  recalcMakloonTotals();
}

function recalcMakloonTotals() {
  var totM = 0, totRp = 0;
  (window.currentMakloonItems || []).forEach(function(it) {
    var m = parseFloat(it.meter) || 0;
    var h = parseFloat(it.hargaPerMeter) || 0;
    totM += m;
    totRp += Math.round(m * h);
  });
  var mEl = document.getElementById('mklTotMeter');
  var rEl = document.getElementById('mklTotTagihan');
  if (mEl) mEl.textContent = (Math.round(totM * 1000) / 1000) + ' m';
  if (rEl) rEl.textContent = 'Rp ' + totRp.toLocaleString('id-ID');
}

function handleSaveMakloon(e, makloonId) {
  e.preventDefault();
  var btn = document.getElementById('btnSaveMakloon');
  var payload = {
    makloonId: makloonId || undefined,
    klien: document.getElementById('mklKlien').value.trim(),
    namaPo: document.getElementById('mklNamaPo') ? document.getElementById('mklNamaPo').value.trim() : '-',
    noWa: document.getElementById('mklNoWa').value.trim(),
    tanggal: document.getElementById('mklTanggal').value,
    metodeBayar: document.getElementById('mklMetode').value,
    totalBayar: document.getElementById('mklBayarAwal').value,
    catatan: document.getElementById('mklCatatan').value.trim(),
    items: window.currentMakloonItems || []
  };
  callBackend('apiSaveMakloonInvoice', payload, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    window.invoicesHubTab = 'makloon';
    loadInvoicesHubView(document.getElementById('viewContainer'));
  });
}

function openMakloonPayModal(makloonId) {
  var m = (window.cachedInvMakloon || []).find(function(x) { return x.makloonId === makloonId; });
  if (!m) return;
  var html =
    '<div class="modal-card" style="max-width:440px;">' +
      '<div class="modal-header"><h3>💳 Bayar Invoice Makloon</h3><button class="btn-icon btn-secondary" onclick="closeModal()">✕</button></div>' +
      '<div class="modal-body">' +
        '<div style="background:#f8fafc;padding:10px 12px;border-radius:10px;border:1px solid var(--border);margin-bottom:12px;font-size:12px;">' +
          '<div><strong>' + m.nomorInvoice + '</strong> • ' + m.klien + '</div>' +
          '<div style="margin-top:4px;">Sisa Tagihan: <strong style="color:#dc2626;font-size:14px;">Rp ' + (m.sisaTagihan || 0).toLocaleString('id-ID') + '</strong></div>' +
        '</div>' +
        '<form onsubmit="handlePayMakloon(event, \'' + makloonId + '\')">' +
          '<div style="margin-bottom:10px;"><label style="font-size:12px;font-weight:600;">Nominal Bayar (Rp) *</label><input type="number" id="mklPayNom" class="input-control" style="width:100%;" min="1" max="' + m.sisaTagihan + '" value="' + m.sisaTagihan + '" required></div>' +
          '<div style="margin-bottom:12px;"><label style="font-size:12px;font-weight:600;">Metode Bayar</label><select id="mklPayMet" class="select-control" style="width:100%;"><option value="Transfer">Transfer Bank</option><option value="Tunai">Tunai / Cash</option><option value="QRIS">QRIS</option></select></div>' +
          '<div class="modal-footer" style="padding:12px 0 0 0;background:transparent;"><button type="button" class="btn btn-secondary" onclick="closeModal()">Batal</button><button type="submit" class="btn btn-primary" id="btnPayMakloon">Simpan Pembayaran</button></div>' +
        '</form>' +
      '</div>' +
    '</div>';
  openModal(html);
}

function handlePayMakloon(e, makloonId) {
  e.preventDefault();
  var btn = document.getElementById('btnPayMakloon');
  callBackend('apiPayMakloonInvoice', {
    makloonId: makloonId,
    nominal: document.getElementById('mklPayNom').value,
    metodeBayar: document.getElementById('mklPayMet').value
  }, btn).then(function(res) {
    showToast(res.message, 'success');
    closeModal();
    window.invoicesHubTab = 'makloon';
    loadInvoicesHubView(document.getElementById('viewContainer'));
  });
}

function handleDeleteMakloon(makloonId, noInv) {
  if (!confirm('Hapus Invoice Makloon ' + noInv + '?')) return;
  callBackend('apiDeleteMakloonInvoice', makloonId).then(function(res) {
    showToast(res.message, 'success');
    loadInvoicesHubView(document.getElementById('viewContainer'));
  });
}

function openMakloonInvoicePrint(makloonId) {
  var m = (window.cachedInvMakloon || []).find(function(x) { return x.makloonId === makloonId; });
  if (!m) return;
  var brandName = (window.cachedAppSettings && window.cachedAppSettings.namaUsaha) || 'ARTEES SUBLIM & KONVEKSI';
  var brandSub = (window.cachedAppSettings && window.cachedAppSettings.tagline) || 'Digital Sublimation Printing & Sportswear Production';
  var brandLogoSrc = (window.cachedAppSettings && window.cachedAppSettings.logoUrl) ? window.cachedAppSettings.logoUrl : ARTEES_SJ_LOGO_URI;
  var brandLogo = '<img src="' + brandLogoSrc + '" style="height:50px;width:50px;object-fit:contain;border-radius:50%;background:#000;display:block;">';
  var stColor = m.statusBayar === 'Lunas' ? '#16a34a' : (m.statusBayar === 'DP' ? '#d97706' : '#dc2626');
  var stBg = m.statusBayar === 'Lunas' ? '#dcfce7' : (m.statusBayar === 'DP' ? '#fef3c7' : '#fee2e2');

  var rowsHtml = (m.items || []).map(function(it, idx) {
    return '<tr style="border-bottom:1px solid #e2e8f0;' + (idx % 2 === 1 ? 'background:#f8fafc;' : '') + '">' +
      '<td style="padding:10px 12px;font-size:12px;color:#64748b;">' + (idx + 1) + '</td>' +
      '<td style="padding:10px 12px;font-size:12px;"><span style="background:#ede9fe;color:#5b21b6;padding:2px 8px;border-radius:6px;font-weight:700;font-size:11px;">' + it.layanan + '</span></td>' +
      '<td style="padding:10px 12px;font-size:12px;font-weight:600;color:#0f172a;">' + (it.deskripsi || '-') + '</td>' +
      '<td style="padding:10px 12px;font-size:12px;text-align:right;font-weight:600;">' + it.meter + ' m</td>' +
      '<td style="padding:10px 12px;font-size:12px;text-align:right;">Rp ' + (it.hargaPerMeter || 0).toLocaleString('id-ID') + '</td>' +
      '<td style="padding:10px 12px;font-size:12px;text-align:right;font-weight:700;color:#0f172a;">Rp ' + (it.subtotal || 0).toLocaleString('id-ID') + '</td>' +
    '</tr>';
  }).join('');

  var invoiceHtml =
    '<div class="modal-card" style="max-width:780px;width:96vw;">' +
      '<div class="modal-header">' +
        '<h3>🖨️ Preview Invoice Profesional Makloon</h3>' +
        '<div style="display:flex;gap:8px;align-items:center;">' +
          '<button class="btn btn-primary btn-sm" onclick="printMakloonPopup()">🖨️ Cetak / Simpan PDF</button>' +
          '<button class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
        '</div>' +
      '</div>' +
      '<div class="modal-body" style="background:#f1f5f9;padding:18px;">' +
        '<div id="makloonPrintArea" style="background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,0.08);font-family:Inter,system-ui,sans-serif;color:#0f172a;">' +
          '<div style="background:linear-gradient(135deg,#0f172a,#1e1b4b);color:#fff;padding:24px 28px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;">' +
            '<div style="display:flex;align-items:center;gap:14px;">' +
              brandLogo +
              '<div>' +
                '<div style="font-size:18px;font-weight:800;letter-spacing:0.5px;">' + brandName + '</div>' +
                '<div style="font-size:11px;color:#cbd5e1;margin-top:2px;">' + brandSub + '</div>' +
              '</div>' +
            '</div>' +
            '<div style="text-align:right;">' +
              '<div style="font-size:24px;font-weight:900;letter-spacing:2px;color:#a5b4fc;">INVOICE</div>' +
              '<div style="font-size:12px;color:#e2e8f0;margin-top:2px;">#' + m.nomorInvoice + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="padding:24px 28px;">' +
            '<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:16px;margin-bottom:22px;padding-bottom:16px;border-bottom:1px solid #e2e8f0;">' +
              '<div>' +
                '<div style="font-size:10px;font-weight:700;letter-spacing:1px;color:#64748b;text-transform:uppercase;">Ditagihkan Kepada (Bill To)</div>' +
                '<div style="font-size:16px;font-weight:800;margin-top:4px;">' + m.klien + '</div>' +
                (m.namaPo && m.namaPo !== '-' ? '<div style="font-size:12px;color:#0f172a;margin-top:2px;">Nama PO: <strong>' + m.namaPo + '</strong></div>' : '') +
                '<div style="font-size:12px;color:#475569;margin-top:2px;">WhatsApp: ' + (m.noWa || '-') + '</div>' +
              '</div>' +
              '<div style="text-align:right;">' +
                '<div style="font-size:12px;color:#475569;">Tanggal Invoice: <strong style="color:#0f172a;">' + m.tanggal + '</strong></div>' +
                '<div style="font-size:12px;color:#475569;margin-top:4px;">Metode Pembayaran: <strong style="color:#0f172a;">' + m.metodeBayar + '</strong></div>' +
                '<div style="margin-top:6px;"><span style="display:inline-block;background:' + stBg + ';color:' + stColor + ';font-size:11px;font-weight:800;padding:4px 12px;border-radius:999px;letter-spacing:0.5px;">' + String(m.statusBayar || '').toUpperCase() + '</span></div>' +
              '</div>' +
            '</div>' +
            '<table style="width:100%;border-collapse:collapse;margin-bottom:20px;">' +
              '<thead><tr style="background:#0f172a;color:#fff;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">' +
                '<th style="padding:10px 12px;text-align:left;">No</th>' +
                '<th style="padding:10px 12px;text-align:left;">Layanan</th>' +
                '<th style="padding:10px 12px;text-align:left;">Deskripsi File / Kain</th>' +
                '<th style="padding:10px 12px;text-align:right;">Panjang</th>' +
                '<th style="padding:10px 12px;text-align:right;">Harga / m</th>' +
                '<th style="padding:10px 12px;text-align:right;">Subtotal</th>' +
              '</tr></thead>' +
              '<tbody>' + rowsHtml + '</tbody>' +
            '</table>' +
            '<div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px;">' +
              '<div style="max-width:340px;font-size:11px;color:#64748b;background:#f8fafc;padding:12px 14px;border-radius:10px;border:1px solid #e2e8f0;">' +
                '<div style="font-weight:700;color:#0f172a;margin-bottom:4px;">Catatan Produksi &amp; Pembayaran:</div>' +
                '<div>' + (m.catatan && m.catatan !== '-' ? m.catatan : 'Terima kasih atas kepercayaan makloon print &amp; press bersama kami.') + '</div>' +
              '</div>' +
              '<div style="min-width:250px;background:#f8fafc;padding:14px 18px;border-radius:12px;border:1px solid #e2e8f0;">' +
                '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;"><span>Total Panjang Cetak</span><strong>' + m.totalMeter + ' Meter</strong></div>' +
                '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px;"><span>Total Tagihan</span><strong>Rp ' + (m.totalTagihan || 0).toLocaleString('id-ID') + '</strong></div>' +
                '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:8px;color:#16a34a;"><span>Sudah Dibayar</span><strong>Rp ' + (m.totalBayar || 0).toLocaleString('id-ID') + '</strong></div>' +
                '<div style="display:flex;justify-content:space-between;font-size:15px;font-weight:900;padding-top:8px;border-top:2px solid #cbd5e1;color:' + (m.sisaTagihan > 0 ? '#dc2626' : '#0f172a') + ';"><span>Sisa Tagihan</span><span>Rp ' + (m.sisaTagihan || 0).toLocaleString('id-ID') + '</span></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 28px;display:flex;justify-content:space-between;font-size:11px;color:#64748b;">' +
            '<span>Diterbitkan oleh: ' + (m.createdBy || 'Admin') + '</span>' +
            '<span>' + brandName + ' • Official Makloon Invoice</span>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  openModal(invoiceHtml);
}

function printMakloonPopup() {
  var area = document.getElementById('makloonPrintArea');
  if (!area) return;
  var win = window.open('', '_blank', 'width=860,height=720');
  if (!win) { window.print(); return; }
  win.document.write('<html><head><title>Invoice Makloon</title><style>body{margin:20px;font-family:Inter,system-ui,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style></head><body>' + area.outerHTML + '<script>window.onload=function(){window.print();};<\/script></body></html>');
  win.document.close();
}

function openCustomerInvoicePDF(orderId) {
  showToast('Menyiapkan Invoice Resmi Pelanggan...', 'info');
  callBackend('apiGetOrderDetails', orderId).then(function(res) {
    if (!res || !res.order) {
      showToast('Data order tidak ditemukan.', 'error');
      return;
    }
    var ord = res.order;
    var items = res.items || [];
    var isLunas = (ord.statusBayar === 'Lunas' && (parseFloat(ord.sisaTagihan) || 0) <= 0);

    // Gabungkan item yang sama agar invoice ringkas & profesional
    var grouped = [];
    var gMap = {};
    items.forEach(function(it) {
      var sz = (it.sizeBreakdown && it.sizeBreakdown.ukuran) ? it.sizeBreakdown.ukuran : (it.ukuran && it.ukuran !== '{}' ? it.ukuran : 'Standar');
      var hrg = parseFloat(it.hargaSatuan) || 0;
      var k = [it.namaModel, it.materialKain || it.material, sz, hrg].join('|');
      if (!gMap[k]) {
        gMap[k] = { namaModel: it.namaModel || 'Jersey Custom', material: it.materialKain || it.material || '-', ukuran: sz, harga: hrg, qty: 0 };
        grouped.push(gMap[k]);
      }
      gMap[k].qty += (parseInt(it.totalPcs, 10) || 1);
    });

    var subTotalVal = parseFloat(ord.hargaKotor) || 0;
    var discVal = parseFloat(ord.diskon) || 0;
    var totalTagihanVal = parseFloat(ord.totalTagihan) || 0;
    var sudahBayarVal = parseFloat(ord.totalBayar) || 0;
    var sisaVal = parseFloat(ord.sisaTagihan) || 0;
    var bp = getBusinessProfileConfig_();
    var sigImgHtml = window.cachedSignatureUrl
      ? '<div style="height:54px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:4px;"><img src="' + escExcelHtml_(window.cachedSignatureUrl) + '" style="max-height:50px;max-width:155px;object-fit:contain;"></div>'
      : '<div style="height:42px;"></div>';

    var invHtml =
      '<div id="customerInvoicePrintArea" style="font-family:\'Inter\',Arial,sans-serif;color:#1e293b;background:#ffffff;position:relative;overflow:hidden;min-height:920px;display:flex;flex-direction:column;justify-content:space-between;font-size:12px;">' +

        // TOP NAVY WAVE HEADER + CONTENT
        '<div>' +
          '<div style="position:relative;background:#073042;color:#ffffff;padding:28px 34px 48px;overflow:hidden;">' +
            '<div style="display:flex;justify-content:space-between;align-items:flex-start;position:relative;z-index:2;">' +
              '<div>' +
                '<div style="font-size:20px;font-weight:900;letter-spacing:0.6px;color:#ffffff;">' + escExcelHtml_(bp.namaUsaha) + '</div>' +
                '<div style="font-size:12px;color:#cbd5e1;margin-top:2px;">' + escExcelHtml_(bp.tagline) + '</div>' +
                '<div style="margin-top:14px;font-size:12px;line-height:1.65;color:#e2e8f0;">' +
                  '<div><span style="display:inline-block;width:62px;color:#94a3b8;">Invoice</span>: <strong style="color:#fff;">#' + (ord.nomorOrder || ord.orderId) + '</strong></div>' +
                  '<div><span style="display:inline-block;width:62px;color:#94a3b8;">Date</span>: ' + (ord.tanggalOrder || '-') + '</div>' +
                '</div>' +
              '</div>' +
              '<div style="text-align:right;">' +
                '<div style="font-size:36px;font-weight:900;letter-spacing:2px;color:#ffffff;line-height:1;">INVOICE</div>' +
                '<div style="display:inline-block;margin-top:10px;padding:4px 12px;border-radius:20px;font-size:11px;font-weight:800;' + (isLunas ? 'background:#10b981;color:#fff;' : 'background:#ef4444;color:#fff;') + '">' +
                  (isLunas ? '✓ LUNAS / PAID' : (ord.statusBayar || 'BELUM LUNAS').toUpperCase()) +
                '</div>' +
              '</div>' +
            '</div>' +
            // SVG Gelombang Putih di Bawah Header
            '<svg viewBox="0 0 1200 120" preserveAspectRatio="none" style="position:absolute;bottom:-1px;left:0;width:100%;height:56px;display:block;">' +
              '<path d="M0,24 C220,110 460,5 760,42 C960,68 1100,98 1200,72 L1200,120 L0,120 Z" fill="#ffffff"></path>' +
            '</svg>' +
          '</div>' +

          // PAYMENT INFO & INVOICE TO
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:10px 34px 22px;">' +
            '<div>' +
              '<div style="font-size:13px;font-weight:800;color:#073042;margin-bottom:6px;">Payment Info:</div>' +
              '<div style="font-size:11px;line-height:1.7;color:#475569;">' +
                '<div><span style="display:inline-block;width:82px;color:#64748b;">Account No</span>: <strong style="color:#0f172a;">' + escExcelHtml_(bp.bankAccount) + '</strong></div>' +
                '<div><span style="display:inline-block;width:82px;color:#64748b;">A/C Name</span>: <strong style="color:#0f172a;">' + escExcelHtml_(bp.bankHolder) + '</strong></div>' +
                '<div><span style="display:inline-block;width:82px;color:#64748b;">Bank Details</span>: <strong style="color:#0f172a;">' + escExcelHtml_(bp.bankName) + '</strong></div>' +
              '</div>' +
            '</div>' +
            '<div>' +
              '<div style="font-size:13px;font-weight:800;color:#073042;margin-bottom:4px;">Invoice To:</div>' +
              '<div style="font-size:15px;font-weight:800;color:#0f172a;">' + (ord.namaPelanggan || '-') + '</div>' +
              '<div style="font-size:11px;color:#475569;margin-top:4px;line-height:1.6;">' +
                'WhatsApp: ' + (ord.nomorWa || '-') + '<br>' +
                'Order: ' + (ord.tipeOrder || 'Offline') + ' (' + (ord.totalPcs || 0) + ' PCS) • Deadline: <strong style="color:#dc2626;">' + (ord.deadline || '-') + '</strong>' +
              '</div>' +
            '</div>' +
          '</div>' +

          // ZEBRA TABLE
          '<div style="padding:0 34px;">' +
            '<table style="width:100%;border-collapse:collapse;font-size:11.5px;">' +
              '<thead>' +
                '<tr style="background:#073042;color:#ffffff;">' +
                  '<th style="padding:10px 10px;text-align:center;width:44px;font-weight:700;">SL.</th>' +
                  '<th style="padding:10px 12px;text-align:left;font-weight:700;">Product Description</th>' +
                  '<th style="padding:10px 12px;text-align:right;width:110px;font-weight:700;">Price</th>' +
                  '<th style="padding:10px 10px;text-align:center;width:55px;font-weight:700;">Qty</th>' +
                  '<th style="padding:10px 12px;text-align:right;width:120px;font-weight:700;">Total</th>' +
                '</tr>' +
              '</thead>' +
              '<tbody>' +
                grouped.map(function(g, idx) {
                  var bg = (idx % 2 === 0) ? '#ffffff' : '#f1f5f9';
                  var sl = (idx + 1 < 10 ? '0' : '') + (idx + 1) + '.';
                  return '<tr style="background:' + bg + ';border-bottom:1px solid #e2e8f0;">' +
                    '<td style="padding:10px;text-align:center;font-weight:700;color:#475569;">' + sl + '</td>' +
                    '<td style="padding:10px 12px;">' +
                      '<div style="font-weight:800;color:#0f172a;">' + g.namaModel + '</div>' +
                      '<div style="font-size:10.5px;color:#64748b;margin-top:2px;">Bahan: ' + g.material + ' • Size: ' + g.ukuran + '</div>' +
                    '</td>' +
                    '<td style="padding:10px 12px;text-align:right;">Rp ' + g.harga.toLocaleString('id-ID') + '</td>' +
                    '<td style="padding:10px 10px;text-align:center;font-weight:700;">' + g.qty + '</td>' +
                    '<td style="padding:10px 12px;text-align:right;font-weight:800;color:#0f172a;">Rp ' + (g.qty * g.harga).toLocaleString('id-ID') + '</td>' +
                  '</tr>';
                }).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>' +

        // BOTTOM SECTION: LEFT NAVY WAVE CONTACT/TERMS + RIGHT SUMMARY/SIGNATURE
        '<div style="display:grid;grid-template-columns:1.15fr 0.85fr;align-items:end;margin-top:28px;">' +
          '<div style="position:relative;background:#073042;color:#ffffff;padding:34px 28px 24px 34px;border-top-right-radius:110px;">' +
            '<div style="font-size:10.5px;line-height:1.65;color:#e2e8f0;margin-bottom:14px;">' +
              '<div><strong style="display:inline-block;width:62px;color:#fff;">WhatsApp</strong>: ' + escExcelHtml_(bp.whatsapp) + '</div>' +
              '<div><strong style="display:inline-block;width:62px;color:#fff;">Address</strong>: ' + escExcelHtml_(bp.alamat) + '</div>' +
            '</div>' +
            '<div style="font-size:12px;font-weight:800;color:#ffffff;margin-bottom:4px;">Terms &amp; Conditions</div>' +
            '<div style="font-size:10px;line-height:1.5;color:#cbd5e1;">' +
              escExcelHtml_(bp.termsPelanggan) +
            '</div>' +
          '</div>' +

          '<div style="padding:0 34px 24px 20px;">' +
            '<table style="width:100%;border-collapse:collapse;font-size:11.5px;margin-bottom:26px;">' +
              '<tr style="background:#f1f5f9;">' +
                '<td style="padding:7px 12px;font-weight:700;color:#334155;">Sub Total</td>' +
                '<td style="padding:7px 6px;width:12px;">:</td>' +
                '<td style="padding:7px 12px;text-align:right;font-weight:700;">Rp ' + subTotalVal.toLocaleString('id-ID') + '</td>' +
              '</tr>' +
              (discVal > 0 ?
                '<tr style="background:#ffffff;">' +
                  '<td style="padding:7px 12px;font-weight:700;color:#dc2626;">Discount</td>' +
                  '<td style="padding:7px 6px;">:</td>' +
                  '<td style="padding:7px 12px;text-align:right;font-weight:700;color:#dc2626;">- Rp ' + discVal.toLocaleString('id-ID') + '</td>' +
                '</tr>' : ''
              ) +
              '<tr style="background:#ffffff;">' +
                '<td style="padding:7px 12px;font-weight:700;color:#16a34a;">Sudah Bayar</td>' +
                '<td style="padding:7px 6px;">:</td>' +
                '<td style="padding:7px 12px;text-align:right;font-weight:700;color:#16a34a;">Rp ' + sudahBayarVal.toLocaleString('id-ID') + '</td>' +
              '</tr>' +
              '<tr style="background:#073042;color:#ffffff;">' +
                '<td style="padding:9px 12px;font-weight:800;">' + (isLunas ? 'Total' : 'Sisa Tagihan') + '</td>' +
                '<td style="padding:9px 6px;font-weight:800;">:</td>' +
                '<td style="padding:9px 12px;text-align:right;font-weight:900;font-size:13px;">Rp ' + (isLunas ? totalTagihanVal : sisaVal).toLocaleString('id-ID') + '</td>' +
              '</tr>' +
            '</table>' +

            '<div style="text-align:center;margin-top:16px;">' +
              sigImgHtml +
              '<div style="border-top:1px solid #94a3b8;width:160px;margin:0 auto;padding-top:5px;font-size:11px;font-weight:700;color:#475569;">Signature</div>' +
              '<div style="font-size:10px;color:#64748b;margin-top:2px;">' + escExcelHtml_(bp.namaUsaha) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    var modalContent =
      '<div class="modal-card" style="max-width:860px;">' +
        '<div class="modal-header">' +
          '<div><h3 style="margin:0;">🧾 Preview Invoice PDF: ' + (ord.nomorOrder || ord.orderId) + '</h3></div>' +
          '<div style="display:flex;gap:8px;">' +
            '<button type="button" class="btn btn-primary btn-sm" onclick="printCustomInvoicePDF(\'' + (ord.nomorOrder || ord.orderId) + '\')">💾 Simpan PDF / Cetak</button>' +
            '<button type="button" class="btn-icon btn-secondary" onclick="closeModal()">✕</button>' +
          '</div>' +
        '</div>' +
        '<div class="modal-body" style="background:#e2e8f0;padding:16px;max-height:78vh;overflow-y:auto;">' +
          '<div style="max-width:760px;margin:0 auto;box-shadow:0 4px 16px rgba(0,0,0,0.12);border-radius:8px;overflow:hidden;">' + invHtml + '</div>' +
        '</div>' +
      '</div>';

    openModal(modalContent);
  });
}

function printCustomInvoicePDF(noOrd) {
  var area = document.getElementById('customerInvoicePrintArea');
  if (!area) return;
  var win = window.open('', '_blank', 'width=850,height=700');
  if (!win) {
    window.print();
    return;
  }
  win.document.write(
    '<!DOCTYPE html><html><head><title>Invoice_' + (noOrd || 'ARTEES') + '</title>' +
    '<style>@page{size:A4;margin:10mm;} body{margin:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}</style>' +
    '</head><body>' + area.outerHTML +
    '<script>window.onload=function(){setTimeout(function(){window.print();},400);};<\/script>' +
    '</body></html>'
  );
  win.document.close();
}
// ============================================================================
// LIVE CHAT GRUP PER ROLE (HYBRID FIREBASE REALTIME DATABASE)
// ============================================================================
var ARTEES_CHAT_FIREBASE_CFG = {
  apiKey: "AIzaSyCZTjrAJ1Nrpkw9qilEM3E-4TJsmCK91Pc",
  authDomain: "artees-chat.firebaseapp.com",
  databaseURL: "https://artees-chat-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "artees-chat",
  storageBucket: "artees-chat.firebasestorage.app",
  messagingSenderId: "24721836650",
  appId: "1:24721836650:web:827bd4ad810a1896415813"
};

window._teamChatState = {
  db: null,
  isOpen: false,
  activeRoom: 'ALL',
  rooms: [],
  messagesByRoom: {},
  unreadByRoom: {},
  listeners: {},
  initializedAt: 0,
  user: null,
  audioCtx: null,
  chatAudioEl: null,
  mp3Unlocked: false,
  lastSoundAt: 0,
  lastOrderSoundAt: 0,
  soundMuted: (function() {
    try { return localStorage.getItem('artees_chat_muted') === '1'; } catch (_e) { return false; }
  })()
};

function ensureTeamChatAudioCtx_() {
  var st = window._teamChatState;
  var Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!st.audioCtx) {
    try { st.audioCtx = new Ctx(); } catch (_e) { return null; }
  }
  return st.audioCtx;
}

function getTeamChatMp3Audio_() {
  var st = window._teamChatState;
  if (typeof Audio === 'undefined') return null;
  if (!st.chatAudioEl) {
    try {
      var a = new Audio('/sounds/chat-notif.mp3');
      a.preload = 'auto';
      a.volume = 1.0;
      st.chatAudioEl = a;
    } catch (_e) {
      return null;
    }
  }
  return st.chatAudioEl;
}

function bindTeamChatAudioUnlock_() {
  if (window._teamChatAudioUnlockBound) return;
  window._teamChatAudioUnlockBound = true;
  var unlockFn = function() {
    var st = window._teamChatState;
    var ctx = ensureTeamChatAudioCtx_();
    if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try { ctx.resume().catch(function() {}); } catch (_e) {}
    }
    var mp3 = getTeamChatMp3Audio_();
    if (mp3 && !st.mp3Unlocked) {
      try {
        mp3.muted = true;
        var pr = mp3.play();
        if (pr && typeof pr.then === 'function') {
          pr.then(function() {
            mp3.pause();
            mp3.currentTime = 0;
            mp3.muted = false;
            st.mp3Unlocked = true;
          }).catch(function() {
            mp3.muted = false;
          });
        } else {
          mp3.pause();
          mp3.currentTime = 0;
          mp3.muted = false;
          st.mp3Unlocked = true;
        }
      } catch (_e) {
        try { mp3.muted = false; } catch (_e2) {}
      }
    }
    if ((!ctx || ctx.state === 'running') && (!mp3 || st.mp3Unlocked)) {
      document.removeEventListener('pointerdown', unlockFn, true);
      document.removeEventListener('keydown', unlockFn, true);
    }
  };
  document.addEventListener('pointerdown', unlockFn, true);
  document.addEventListener('keydown', unlockFn, true);
}

function playWebAudioChime_(tones, waveType) {
  try {
    var ctx = ensureTeamChatAudioCtx_();
    if (!ctx) return;
    var schedule = function() {
      var outNode = ctx.destination;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-16, ctx.currentTime);
        comp.ratio.setValueAtTime(6, ctx.currentTime);
        comp.connect(ctx.destination);
        outNode = comp;
      }
      var start = ctx.currentTime + 0.015;
      tones.forEach(function(t) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = waveType || 'triangle';
        osc.frequency.setValueAtTime(t.freq, start + t.offset);
        gain.gain.setValueAtTime(0.0001, start + t.offset);
        gain.gain.linearRampToValueAtTime(t.peak, start + t.offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + t.offset + t.dur);
        osc.connect(gain);
        gain.connect(outNode);
        osc.start(start + t.offset);
        osc.stop(start + t.offset + t.dur + 0.02);
      });
    };
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().then(schedule).catch(function() {});
    } else {
      schedule();
    }
  } catch (_e) {}
}

function playTeamChatFallbackChime_() {
  playWebAudioChime_([
    { freq: 880, offset: 0, dur: 0.16, peak: 0.65 },
    { freq: 1318.5, offset: 0.12, dur: 0.28, peak: 0.72 }
  ], 'triangle');
}

function playTeamChatNotifySound_() {
  var st = window._teamChatState;
  if (!st || st.soundMuted) return;
  var nowMs = Date.now();
  if (nowMs - (st.lastSoundAt || 0) < 1500) return;
  st.lastSoundAt = nowMs;

  var mp3 = getTeamChatMp3Audio_();
  if (mp3) {
    try {
      mp3.muted = false;
      mp3.volume = 1.0;
      mp3.currentTime = 0;
      var pr = mp3.play();
      if (pr && typeof pr.catch === 'function') {
        pr.catch(function() { playTeamChatFallbackChime_(); });
      }
      return;
    } catch (_e) {}
  }
  playTeamChatFallbackChime_();
}

function playNewOrderNotifySound_() {
  var st = window._teamChatState;
  if (st && st.soundMuted) return;
  var nowMs = Date.now();
  if (st && nowMs - (st.lastOrderSoundAt || 0) < 1200) return;
  if (st) st.lastOrderSoundAt = nowMs;

  // Distinct bright 3-tone cashier/shop bell (C6 -> E6 -> G6)
  playWebAudioChime_([
    { freq: 1046.5, offset: 0, dur: 0.13, peak: 0.68 },
    { freq: 1318.5, offset: 0.10, dur: 0.14, peak: 0.72 },
    { freq: 1568.0, offset: 0.21, dur: 0.34, peak: 0.78 }
  ], 'triangle');
}

function toggleTeamChatSoundMute() {
  var st = window._teamChatState;
  st.soundMuted = !st.soundMuted;
  try { localStorage.setItem('artees_chat_muted', st.soundMuted ? '1' : '0'); } catch (_e) {}
  var btn = document.getElementById('teamChatMuteBtn');
  if (btn) {
    btn.textContent = st.soundMuted ? '🔕' : '🔔';
    btn.title = st.soundMuted ? 'Suara notifikasi nonaktif (klik untuk aktifkan)' : 'Suara notifikasi aktif (klik untuk bisukan)';
  }
  if (!st.soundMuted) {
    st.lastSoundAt = 0;
    ensureTeamChatAudioCtx_();
    playTeamChatNotifySound_();
    if (typeof showToast === 'function') showToast('🔔 Suara notifikasi aktif (Chat: Terompet • Order Baru: Bel)', 'success');
  } else {
    if (typeof showToast === 'function') showToast('🔕 Suara notifikasi dibisukan', 'neutral');
  }
}

function getTeamChatRoomsForRole_(role) {
  var r = String(role || '').toUpperCase();
  var allRooms = [
    { id: 'ALL', label: '🌐 Umum' },
    { id: 'SUBLIM', label: '🎨 Sublim' },
    { id: 'CUTTING', label: '✂️ Cutting' },
    { id: 'QC', label: '🔍 QC/Press' },
    { id: 'PACKING', label: '📦 Packing' },
    { id: 'ADMIN', label: '🧾 Admin' },
    { id: 'OWNER', label: '👑 Owner' }
  ];
  if (r === 'OWNER' || r === 'ADMIN' || r === 'SUPERADMIN' || r === 'ADMIN_OPERASIONAL') {
    return allRooms;
  }
  var filtered = [allRooms[0]];
  var matched = allRooms.find(function(rm) { return rm.id === r; });
  if (matched) {
    filtered.push(matched);
  } else if (r) {
    filtered.push({ id: r, label: '💬 ' + r });
  }
  return filtered;
}

function initTeamChatWidget(user) {
  var root = document.getElementById('teamChatWidgetRoot');
  if (!root || !user) return;
  destroyTeamChatWidget();

  if (typeof firebase === 'undefined' || !firebase.database) {
    return;
  }
  try {
    if (!firebase.apps || firebase.apps.length === 0) {
      firebase.initializeApp(ARTEES_CHAT_FIREBASE_CFG);
    }
    var db = firebase.database();
    var st = window._teamChatState;
    var roleUp = String(user.role || 'ADMIN').toUpperCase();
    st.db = db;
    st.user = user;
    st.rooms = getTeamChatRoomsForRole_(roleUp);
    st.activeRoom = (st.rooms.length > 1 && roleUp !== 'OWNER' && roleUp !== 'ADMIN') ? st.rooms[1].id : 'ALL';
    st.messagesByRoom = {};
    st.unreadByRoom = {};
    st.initializedAt = Date.now();
    st.isOpen = false;
    bindTeamChatAudioUnlock_();

    root.style.display = 'block';
    renderTeamChatShell_();

    st.rooms.forEach(function(rm) {
      st.messagesByRoom[rm.id] = [];
      st.unreadByRoom[rm.id] = 0;
      var ref = db.ref('team_chat/' + rm.id).limitToLast(60);
      var initialLoadDone = false;
      var initialKeys = {};
      ref.once('value', function() { initialLoadDone = true; });
      var handler = ref.on('child_added', function(snap) {
        var val = snap.val();
        if (!val) return;
        val._key = snap.key;
        if (!initialLoadDone) {
          initialKeys[val._key] = true;
        }
        var list = st.messagesByRoom[rm.id] || [];
        if (list.some(function(m) { return m._key === val._key; })) return;
        list.push(val);
        if (list.length > 80) list.shift();
        st.messagesByRoom[rm.id] = list;

        var isOwn = val.userId && st.user && val.userId === st.user.userId;
        var isNewLive = initialLoadDone && !initialKeys[val._key];
        if (isNewLive && !isOwn) {
          playTeamChatNotifySound_();
          if (!st.isOpen || st.activeRoom !== rm.id) {
            st.unreadByRoom[rm.id] = (st.unreadByRoom[rm.id] || 0) + 1;
            updateTeamChatBadges_();
            var previewTxt = val.text ? String(val.text).slice(0, 60) : (val.image ? '📷 Mengirim gambar' : '');
            showToast('💬 [' + rm.id + '] ' + (val.nama || 'Tim') + ': ' + previewTxt, 'neutral');
          }
        }
        if (st.isOpen && st.activeRoom === rm.id) {
          renderTeamChatMessages_();
        }
      });
      st.listeners[rm.id] = { ref: ref, handler: handler };
    });
  } catch (err) {
    console.error('Firebase Chat init error:', err);
  }
}

function destroyTeamChatWidget() {
  var st = window._teamChatState;
  if (st && st.listeners) {
    Object.keys(st.listeners).forEach(function(rmId) {
      var item = st.listeners[rmId];
      if (item && item.ref && item.handler) {
        try { item.ref.off('child_added', item.handler); } catch (e) {}
      }
    });
  }
  st.listeners = {};
  st.isOpen = false;
  var root = document.getElementById('teamChatWidgetRoot');
  if (root) {
    root.innerHTML = '';
    root.style.display = 'none';
  }
}

function renderTeamChatShell_() {
  var root = document.getElementById('teamChatWidgetRoot');
  var st = window._teamChatState;
  if (!root) return;

  var roomTabsHtml = st.rooms.map(function(rm) {
    var active = rm.id === st.activeRoom;
    return '<button type="button" id="chatRoomTab_' + rm.id + '" onclick="switchTeamChatRoom(\'' + rm.id + '\')" ' +
      'style="border:none;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;' +
      (active ? 'background:#4f46e5;color:#fff;' : 'background:#f1f5f9;color:#334155;') + '">' +
      rm.label + '<span id="chatRoomBadge_' + rm.id + '" style="display:none;background:#ef4444;color:#fff;font-size:9px;padding:1px 5px;border-radius:999px;">0</span>' +
    '</button>';
  }).join('');

  root.innerHTML =
    '<button type="button" id="teamChatFab" onclick="toggleTeamChatBox()" ' +
      'style="position:fixed;bottom:20px;right:20px;z-index:9990;background:linear-gradient(135deg,#4f46e5 0%,#312e81 100%);color:#fff;border:none;border-radius:999px;padding:11px 18px;font-size:13px;font-weight:800;box-shadow:0 10px 25px rgba(79,70,229,0.35);cursor:pointer;display:flex;align-items:center;gap:8px;">' +
      '<span>💬 Chat Tim</span>' +
      '<span id="teamChatTotalBadge" style="display:none;background:#ef4444;color:#fff;font-size:11px;font-weight:800;padding:1px 7px;border-radius:999px;">0</span>' +
    '</button>' +

    '<div id="teamChatPanel" style="display:none;position:fixed;bottom:76px;right:20px;z-index:9991;width:360px;max-width:94vw;height:480px;max-height:76vh;background:#ffffff;border-radius:16px;box-shadow:0 20px 50px rgba(15,23,42,0.28);border:1px solid #cbd5e1;flex-direction:column;overflow:hidden;">' +
      '<div style="background:linear-gradient(135deg,#312e81 0%,#4f46e5 100%);color:#fff;padding:12px 14px;display:flex;justify-content:space-between;align-items:center;">' +
        '<div>' +
          '<div style="font-size:14px;font-weight:800;">💬 Live Chat Grup Tim</div>' +
          '<div style="font-size:10px;opacity:0.9;"><span style="color:#4ade80;">●</span> Real-Time Firebase • ' + ((st.user && st.user.role) || '') + '</div>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px;">' +
          '<button type="button" id="teamChatMuteBtn" onclick="toggleTeamChatSoundMute()" title="' + (st.soundMuted ? 'Suara notifikasi nonaktif (klik untuk aktifkan)' : 'Suara notifikasi aktif (klik untuk bisukan)') + '" style="background:rgba(255,255,255,0.18);border:none;color:#fff;border-radius:8px;width:28px;height:28px;cursor:pointer;font-size:13px;">' + (st.soundMuted ? '🔕' : '🔔') + '</button>' +
          '<button type="button" onclick="toggleTeamChatBox(false)" style="background:rgba(255,255,255,0.18);border:none;color:#fff;border-radius:8px;width:28px;height:28px;cursor:pointer;font-weight:700;">✕</button>' +
        '</div>' +
      '</div>' +
      '<div style="padding:8px 10px;border-bottom:1px solid #e2e8f0;background:#fff;display:flex;gap:6px;overflow-x:auto;">' +
        roomTabsHtml +
      '</div>' +
      '<div id="teamChatMessagesBox" style="flex:1;overflow-y:auto;padding:12px;background:#f8fafc;display:flex;flex-direction:column;gap:8px;"></div>' +
      '<div id="teamChatImagePreviewBar" style="display:none;padding:6px 10px;border-top:1px solid #e2e8f0;background:#f1f5f9;align-items:center;justify-content:space-between;gap:8px;">' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          '<img id="teamChatImagePreviewImg" src="" style="width:44px;height:44px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;">' +
          '<span style="font-size:11px;font-weight:600;color:#334155;">Gambar siap dikirim</span>' +
        '</div>' +
        '<button type="button" onclick="clearTeamChatPendingImage()" style="background:#fff;border:1px solid #cbd5e1;color:#dc2626;border-radius:6px;padding:2px 8px;font-size:11px;font-weight:700;cursor:pointer;">✕ Batal</button>' +
      '</div>' +
      '<form onsubmit="sendTeamChatMessage(event)" style="padding:10px;border-top:1px solid #e2e8f0;background:#fff;display:flex;align-items:center;gap:6px;">' +
        '<input type="file" id="teamChatImageInput" accept="image/*" style="display:none;" onchange="handleTeamChatImageSelect(event)">' +
        '<button type="button" onclick="document.getElementById(\'teamChatImageInput\').click()" title="Kirim Gambar (atau Paste Ctrl+V)" style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;cursor:pointer;font-size:14px;line-height:1;">📷</button>' +
        '<input type="text" id="teamChatInput" class="input-control" maxlength="500" placeholder="Tulis pesan / Paste foto (Ctrl+V)..." onpaste="handleTeamChatPaste(event)" style="flex:1;padding:8px 10px;font-size:12px;" autocomplete="off">' +
        '<button type="submit" class="btn btn-primary btn-sm" style="padding:8px 14px;font-weight:700;">Kirim</button>' +
      '</form>' +
    '</div>';
}

function toggleTeamChatBox(forceState) {
  var st = window._teamChatState;
  st.isOpen = (typeof forceState === 'boolean') ? forceState : !st.isOpen;
  var panel = document.getElementById('teamChatPanel');
  if (panel) panel.style.display = st.isOpen ? 'flex' : 'none';
  if (st.isOpen) {
    st.unreadByRoom[st.activeRoom] = 0;
    updateTeamChatBadges_();
    renderTeamChatMessages_();
    var inp = document.getElementById('teamChatInput');
    if (inp) setTimeout(function() { inp.focus(); }, 60);
  }
}

function switchTeamChatRoom(roomId) {
  var st = window._teamChatState;
  st.activeRoom = roomId;
  st.unreadByRoom[roomId] = 0;
  st.rooms.forEach(function(rm) {
    var tab = document.getElementById('chatRoomTab_' + rm.id);
    if (tab) {
      var act = rm.id === roomId;
      tab.style.background = act ? '#4f46e5' : '#f1f5f9';
      tab.style.color = act ? '#fff' : '#334155';
    }
  });
  updateTeamChatBadges_();
  renderTeamChatMessages_();
}

function updateTeamChatBadges_() {
  var st = window._teamChatState;
  var total = 0;
  st.rooms.forEach(function(rm) {
    var cnt = st.unreadByRoom[rm.id] || 0;
    total += cnt;
    var rb = document.getElementById('chatRoomBadge_' + rm.id);
    if (rb) {
      rb.style.display = cnt > 0 ? 'inline-block' : 'none';
      rb.textContent = cnt > 99 ? '99+' : String(cnt);
    }
  });
  var tb = document.getElementById('teamChatTotalBadge');
  if (tb) {
    tb.style.display = total > 0 ? 'inline-block' : 'none';
    tb.textContent = total > 99 ? '99+' : String(total);
  }
}

function formatChatMessageText_(raw) {
  var safe = String(raw || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return safe.replace(/\b(ORD-\d{6}-\d+)\b/g, function(m) {
    return '<a href="#" onclick="openOrderDetailModal(\'\', \'' + m + '\'); return false;" style="color:inherit;text-decoration:underline;font-weight:800;">' + m + '</a>';
  });
}

function compressTeamChatImage_(dataUrl, callback) {
  var img = new Image();
  img.onload = function() {
    try {
      var maxDim = 800;
      var w = img.width || 800;
      var h = img.height || 800;
      if (w > maxDim || h > maxDim) {
        if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
        else { w = Math.round((w * maxDim) / h); h = maxDim; }
      }
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      var out = canvas.toDataURL('image/jpeg', 0.72);
      callback((out && out.length < dataUrl.length) ? out : dataUrl);
    } catch (err) {
      callback(dataUrl);
    }
  };
  img.onerror = function() { callback(''); };
  img.src = dataUrl;
}

function setTeamChatPendingImage_(file) {
  if (!file) return;
  if (file.size > 5242880) {
    showToast('Ukuran gambar maksimal 5 MB!', 'error');
    return;
  }
  var reader = new FileReader();
  reader.onload = function(ev) {
    compressTeamChatImage_(ev.target.result, function(compressed) {
      if (!compressed) {
        showToast('Gagal memproses gambar.', 'error');
        return;
      }
      window._teamChatState.pendingImage = compressed;
      var bar = document.getElementById('teamChatImagePreviewBar');
      var imgEl = document.getElementById('teamChatImagePreviewImg');
      if (imgEl) imgEl.src = compressed;
      if (bar) bar.style.display = 'flex';
      var inp = document.getElementById('teamChatInput');
      if (inp) inp.focus();
    });
  };
  reader.readAsDataURL(file);
}

function handleTeamChatImageSelect(event) {
  var inp = event.target;
  var file = inp.files && inp.files[0];
  if (file) setTeamChatPendingImage_(file);
  inp.value = '';
}

function handleTeamChatPaste(event) {
  var items = (event.clipboardData || (event.originalEvent && event.originalEvent.clipboardData) || {}).items;
  if (!items) return;
  for (var i = 0; i < items.length; i++) {
    if (items[i].type && items[i].type.indexOf('image/') === 0) {
      var file = items[i].getAsFile();
      if (file) {
        event.preventDefault();
        setTeamChatPendingImage_(file);
      }
      break;
    }
  }
}

function clearTeamChatPendingImage() {
  window._teamChatState.pendingImage = '';
  var bar = document.getElementById('teamChatImagePreviewBar');
  var imgEl = document.getElementById('teamChatImagePreviewImg');
  if (imgEl) imgEl.src = '';
  if (bar) bar.style.display = 'none';
}

function openTeamChatImageModal(msgKey) {
  var st = window._teamChatState;
  var list = st.messagesByRoom[st.activeRoom] || [];
  var msg = list.find(function(x) { return x._key === msgKey; });
  if (!msg || !msg.image) return;
  openModal(
    '<div class="modal-header">' +
      '<h3>📷 Foto dari ' + String(msg.nama || 'Tim').replace(/</g, '&lt;') + ' (' + String(msg.role || '').replace(/</g, '&lt;') + ')</h3>' +
      '<button type="button" class="btn-icon" onclick="closeModal()">✕</button>' +
    '</div>' +
    '<div class="modal-body" style="text-align:center;background:#0f172a;padding:16px;">' +
      '<img src="' + msg.image + '" style="max-width:100%;max-height:72vh;border-radius:8px;object-fit:contain;">' +
      (msg.text ? '<p style="color:#e2e8f0;font-size:13px;margin:10px 0 0;">' + formatChatMessageText_(msg.text) + '</p>' : '') +
    '</div>'
  );
}

function renderTeamChatMessages_() {
  var box = document.getElementById('teamChatMessagesBox');
  var st = window._teamChatState;
  if (!box) return;
  var msgs = st.messagesByRoom[st.activeRoom] || [];
  if (msgs.length === 0) {
    box.innerHTML = '<div style="margin:auto;text-align:center;color:#94a3b8;font-size:12px;padding:20px;">Belum ada pesan di grup <strong>' + st.activeRoom + '</strong>.<br>Mulai koordinasi tim di sini!</div>';
    return;
  }
  box.innerHTML = msgs.map(function(m) {
    var isOwn = m.userId && st.user && m.userId === st.user.userId;
    var dt = m.ts ? new Date(m.ts) : new Date();
    var hh = String(dt.getHours()).padStart(2, '0') + ':' + String(dt.getMinutes()).padStart(2, '0');
    var imgHtml = m.image
      ? '<img src="' + m.image + '" onclick="openTeamChatImageModal(\'' + String(m._key || '').replace(/'/g, "\\'") + '\')" title="Klik untuk perbesar" style="display:block;max-width:100%;max-height:190px;border-radius:8px;margin-bottom:' + (m.text ? '6px' : '2px') + ';cursor:pointer;object-fit:cover;">'
      : '';
    return '<div style="display:flex;flex-direction:column;align-items:' + (isOwn ? 'flex-end' : 'flex-start') + ';">' +
      (!isOwn ? '<div style="font-size:10px;color:#64748b;margin:0 4px 2px;"><strong>' + String(m.nama || 'Tim').replace(/</g, '&lt;') + '</strong> • <span style="color:#4f46e5;font-weight:700;">' + String(m.role || '').replace(/</g, '&lt;') + '</span></div>' : '') +
      '<div style="max-width:84%;padding:8px 11px;border-radius:12px;font-size:12px;line-height:1.4;word-break:break-word;' +
        (isOwn ? 'background:#4f46e5;color:#fff;border-bottom-right-radius:4px;' : 'background:#ffffff;color:#0f172a;border:1px solid #e2e8f0;border-bottom-left-radius:4px;') + '">' +
        imgHtml +
        (m.text ? '<div>' + formatChatMessageText_(m.text) + '</div>' : '') +
        '<div style="font-size:9px;margin-top:3px;text-align:right;opacity:0.75;">' + hh + '</div>' +
      '</div>' +
    '</div>';
  }).join('');
  box.scrollTop = box.scrollHeight;
}

function sendTeamChatMessage(e) {
  e.preventDefault();
  var st = window._teamChatState;
  var inp = document.getElementById('teamChatInput');
  if (!inp || !st.db || !st.user) return;
  var txt = inp.value.trim();
  var imgData = st.pendingImage || '';
  if (!txt && !imgData) return;
  inp.value = '';
  clearTeamChatPendingImage();
  var payload = {
    userId: st.user.userId || st.user.username,
    nama: st.user.namaLengkap || st.user.username,
    role: st.user.role || '-',
    text: txt.slice(0, 500),
    ts: firebase.database.ServerValue.TIMESTAMP
  };
  if (imgData) payload.image = imgData;
  st.db.ref('team_chat/' + st.activeRoom).push(payload).catch(function(err) {
    showToast('Gagal kirim chat: ' + (err.message || err), 'error');
  });
}

(function() {
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', __arteesBoot_);
  } else {
    __arteesBoot_();
  }
})();