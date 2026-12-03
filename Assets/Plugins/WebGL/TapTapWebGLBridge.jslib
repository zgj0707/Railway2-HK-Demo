mergeInto(LibraryManager.library, {
  TapTapJS_IsAvailable: function () {
    if (typeof window === "undefined") return 0;
    var hasTap = typeof tap !== "undefined" && typeof tap.createRewardedVideoAd === "function";
    var hasWindowTap = window.tap && typeof window.tap.createRewardedVideoAd === "function";
    var hasLegacy = typeof window.ShowRewardVideoAd === "function" ||
      (window.tap && typeof window.tap.showRewardVideoAd === "function") ||
      (window.TapSDK && typeof window.TapSDK.showRewardVideoAd === "function");
    return (hasTap || hasWindowTap || hasLegacy) ? 1 : 0;
  },

  TapTapJS_PreloadRewardVideoAd: function () {
    if (typeof window === "undefined") return;
    var tapObj = typeof tap !== "undefined" ? tap : (window.tap || null);
    if (!tapObj || typeof tapObj.createRewardedVideoAd !== "function") return;

    try {
      var placements = { landscape: "1054323", portrait: "1054324" };
      var width = typeof globalThis !== "undefined" ? globalThis.innerWidth : window.innerWidth;
      var height = typeof globalThis !== "undefined" ? globalThis.innerHeight : window.innerHeight;
      if (!(width > 0 && height > 0) && typeof tapObj.getSystemInfoSync === "function") {
        var info = tapObj.getSystemInfoSync() || {};
        var hasWin = info.windowWidth > 0 && info.windowHeight > 0;
        width = hasWin ? info.windowWidth : info.screenWidth;
        height = hasWin ? info.windowHeight : info.screenHeight;
      }
      if (!(width > 0 && height > 0)) return;

      var orientation = width > height ? "landscape" : "portrait";
      var adUnitId = placements[orientation];
      if (!adUnitId) return;

      var mgr = window.__ttRewardedAdMgr;
      if (mgr && mgr.ad && mgr.orientation === orientation) return;

      if (mgr && mgr.ad && typeof mgr.ad.destroy === "function") {
        try { mgr.ad.destroy(); } catch (e) {}
      }

      var ad = tapObj.createRewardedVideoAd({ adUnitId: adUnitId, orientation: orientation });
      mgr = {
        ad: ad,
        orientation: orientation,
        adUnitId: adUnitId,
        activeSettler: null
      };
      window.__ttRewardedAdMgr = mgr;

      ad.onLoad(function () {
        console.log("[TapTapAd] rewarded video loaded:", adUnitId, orientation);
      });

      ad.onError(function (err) {
        var code = err && (err.errCode || err.code) ? String(err.errCode || err.code) : "AD_ERROR";
        var msg = err && (err.errMsg || err.message) ? String(err.errMsg || err.message) : "ad load/show error";
        console.error("[TapTapAd] error:", code, msg);
        if (mgr.activeSettler) {
          var settler = mgr.activeSettler;
          mgr.activeSettler = null;
          settler(false, false, code, msg);
        }
      });

      ad.onClose(function (res) {
        var isEnded = !!(res && res.isEnded);
        console.log("[TapTapAd] closed, isEnded:", isEnded);
        if (mgr.activeSettler) {
          var settler = mgr.activeSettler;
          mgr.activeSettler = null;
          if (isEnded) {
            settler(true, false, "", "ok");
          } else {
            settler(false, true, "MANUAL_CLOSE", "embed manual close");
          }
        }
      });

      if (typeof ad.load === "function") {
        ad.load().catch(function (err) {
          console.warn("[TapTapAd] preload skipped/failed:", err);
        });
      }
    } catch (e) {
      console.warn("[TapTapAd] preload exception:", e);
    }
  },

  TapTapJS_ShowRewardVideoAd: function (requestIdPtr, adKeyPtr, itemNamePtr) {
    var readStr = typeof UTF8ToString === "function" ? UTF8ToString : Pointer_stringify;
    var requestId = readStr(requestIdPtr);
    var adKey = readStr(adKeyPtr);
    var itemName = readStr(itemNamePtr);
    var settled = false;

    function sendResult(success, manualClose, errorCode, message) {
      if (settled) return;
      settled = true;
      var payload = JSON.stringify({
        requestId: requestId,
        adKey: adKey,
        success: !!success,
        manualClose: !!manualClose,
        errorCode: String(errorCode || ""),
        message: String(message || "")
      });
      if (typeof SendMessage === "function") {
        SendMessage("TapTapSdkBridgeHost", "OnJsAdCallback", payload);
      }
    }

    // 1. 优先使用 TapTap 小游戏/H5 官方全局 tap.createRewardedVideoAd API
    var tapObj = typeof window !== "undefined"
      ? (typeof tap !== "undefined" ? tap : (window.tap || null))
      : null;

    if (tapObj && typeof tapObj.createRewardedVideoAd === "function") {
      try {
        var placements = { landscape: "1054323", portrait: "1054324" };
        var width = typeof globalThis !== "undefined" ? globalThis.innerWidth : window.innerWidth;
        var height = typeof globalThis !== "undefined" ? globalThis.innerHeight : window.innerHeight;
        if (!(width > 0 && height > 0) && typeof tapObj.getSystemInfoSync === "function") {
          var info = tapObj.getSystemInfoSync() || {};
          var hasWin = info.windowWidth > 0 && info.windowHeight > 0;
          width = hasWin ? info.windowWidth : info.screenWidth;
          height = hasWin ? info.windowHeight : info.screenHeight;
        }
        if (!(width > 0 && height > 0)) {
          sendResult(false, false, "WINDOW_NOT_READY", "游戏窗口尺寸未就绪");
          return;
        }

        var orientation = width > height ? "landscape" : "portrait";
        var adUnitId = placements[orientation];
        if (!adUnitId) {
          sendResult(false, false, "NO_PLACEMENT", "当前方向没有可用激励位");
          return;
        }

        var attemptId = 0;
        var fallbackUsed = false;

        function startAttempt(targetOrientation, forceNew) {
          if (settled) return;
          var id = ++attemptId;
          var mgr = window.__ttRewardedAdMgr;
          var unit = placements[targetOrientation];

          function finish(success, manualClose, code, message) {
            if (settled || id !== attemptId) return;
            if (mgr && mgr.activeSettler === finish) mgr.activeSettler = null;
            if (!success && !manualClose && targetOrientation === "landscape" && !fallbackUsed) {
              fallbackUsed = true;
              startAttempt("portrait", true);
              return;
            }
            sendResult(success, manualClose, code, message);
          }

          try {
            if (forceNew || !mgr || !mgr.ad || mgr.orientation !== targetOrientation) {
              if (mgr && mgr.ad && typeof mgr.ad.destroy === "function") {
                try { mgr.ad.destroy(); } catch (e) {}
              }
              var ad = tapObj.createRewardedVideoAd({ adUnitId: unit, orientation: targetOrientation });
              mgr = { ad: ad, orientation: targetOrientation, adUnitId: unit, activeSettler: null };
              window.__ttRewardedAdMgr = mgr;
              (function (ownedMgr) {
                ad.onLoad(function () { console.log("[TapTapAd] rewarded video loaded:", unit, targetOrientation); });
                ad.onError(function (err) {
                  var code = err && (err.errCode || err.code) ? String(err.errCode || err.code) : "AD_ERROR";
                  var msg = err && (err.errMsg || err.message) ? String(err.errMsg || err.message) : "ad error";
                  if (ownedMgr.activeSettler) ownedMgr.activeSettler(false, false, code, msg);
                });
                ad.onClose(function (res) {
                  if (ownedMgr.activeSettler) ownedMgr.activeSettler(!!(res && res.isEnded), !(res && res.isEnded),
                    res && res.isEnded ? "" : "MANUAL_CLOSE", res && res.isEnded ? "ok" : "embed manual close");
                });
              })(mgr);
            }
            mgr.activeSettler = finish;
            Promise.resolve(mgr.ad.show()).catch(function (showError) {
              if (settled || id !== attemptId) return;
              if (!mgr.ad || typeof mgr.ad.load !== "function") {
                finish(false, false, "SHOW_FAILED", "广告未就绪");
                return;
              }
              return Promise.resolve(mgr.ad.load()).then(function () {
                if (!settled && id === attemptId) return mgr.ad.show();
              }).catch(function (err) {
                var code = err && (err.errCode || err.code) ? String(err.errCode || err.code) : "RETRY_FAILED";
                var msg = err && (err.errMsg || err.message) ? String(err.errMsg || err.message) : "广告暂无填充";
                finish(false, false, code, msg);
              });
            });
          } catch (err) {
            finish(false, false, "EXCEPTION", err && err.message ? err.message : "tap ad exception");
          }
        }
        startAttempt(orientation, false);
      } catch (e) {
        sendResult(false, false, "EXCEPTION", e && e.message ? e.message : "tap ad exception");
      }
      return;
    }

    // 2. 兼容旧式全局函数注入
    function resolveLegacyAdFn() {
      if (typeof window === "undefined") return null;
      if (typeof window.ShowRewardVideoAd === "function") return window.ShowRewardVideoAd;
      if (window.tap && typeof window.tap.showRewardVideoAd === "function") {
        return function (opts) { return window.tap.showRewardVideoAd(opts); };
      }
      if (window.TapSDK && typeof window.TapSDK.showRewardVideoAd === "function") {
        return function (opts) { return window.TapSDK.showRewardVideoAd(opts); };
      }
      return null;
    }

    var adFn = resolveLegacyAdFn();
    if (adFn) {
      try {
        adFn({
          adKey: adKey,
          onSuccess: function (res) {
            var msg = res && res.message ? String(res.message) : "";
            if (msg === "embed manual close") {
              sendResult(false, true, "MANUAL_CLOSE", msg);
              return;
            }
            if (!res || res.success === true) {
              sendResult(true, false, "", msg || "ok");
            } else {
              sendResult(false, false, res.code || "FAILED", msg || "ad failed");
            }
          },
          onError: function (res) {
            var msg = res && res.message ? String(res.message) : (res ? String(res) : "ad error");
            var code = res && res.code ? String(res.code) : "AD_ERROR";
            var isManual = msg === "embed manual close" || code === "MANUAL_CLOSE";
            sendResult(false, isManual, code, msg);
          }
        });
      } catch (e) {
        sendResult(false, false, "EXCEPTION", e && e.message ? e.message : "ad invoke exception");
      }
      return;
    }

    // 3. 普通离线浏览器预览环境未注入宿主 TapTap 广告 SDK 时，弹出仿真激励短片倒计时框
    try {
      if (typeof document !== "undefined" && document.body) {
        var existing = document.getElementById("tt-preview-ad-overlay");
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);

        var overlay = document.createElement("div");
        overlay.id = "tt-preview-ad-overlay";
        overlay.style.cssText = "position:fixed;inset:0;z-index:999999;background:rgba(16,20,28,0.88);display:flex;align-items:center;justify-content:center;font-family:sans-serif;color:#f7f4ec;";

        var card = document.createElement("div");
        card.style.cssText = "width:min(88vw,420px);background:#1e2633;border:1px solid rgba(255,255,255,0.16);border-radius:16px;padding:24px;box-sizing:border-box;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,0.5);";

        var title = document.createElement("div");
        title.style.cssText = "font-size:18px;font-weight:700;margin-bottom:8px;";
        title.textContent = "TapTap 激励视频预览";

        var sub = document.createElement("div");
        sub.style.cssText = "font-size:14px;color:#b8c3d4;margin-bottom:18px;line-height:1.5;";
        sub.textContent = "奖励项目：" + (itemName || adKey) + "（当前为离线预览通道）";

        var timerEl = document.createElement("div");
        timerEl.style.cssText = "font-size:28px;font-weight:700;color:#7cc47f;margin-bottom:18px;";
        var remain = 3;
        timerEl.textContent = "还剩 " + remain + " 秒可领取奖励";

        var btnRow = document.createElement("div");
        btnRow.style.cssText = "display:flex;gap:12px;justify-content:center;";

        var claimBtn = document.createElement("button");
        claimBtn.disabled = true;
        claimBtn.style.cssText = "flex:1;padding:10px 14px;border:none;border-radius:10px;background:#49617a;color:#cbd5e1;font-size:14px;font-weight:600;cursor:not-allowed;";
        claimBtn.textContent = "请稍候...";

        var closeBtn = document.createElement("button");
        closeBtn.style.cssText = "padding:10px 16px;border:none;border-radius:10px;background:#593232;color:#ffd6d6;font-size:14px;cursor:pointer;";
        closeBtn.textContent = "提前关闭";

        function cleanup() {
          if (intervalId) { clearInterval(intervalId); intervalId = 0; }
          if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
        }

        closeBtn.onclick = function () {
          cleanup();
          sendResult(false, true, "MANUAL_CLOSE", "embed manual close");
        };

        claimBtn.onclick = function () {
          if (claimBtn.disabled) return;
          cleanup();
          sendResult(true, false, "", "preview ad completed");
        };

        btnRow.appendChild(claimBtn);
        btnRow.appendChild(closeBtn);
        card.appendChild(title);
        card.appendChild(sub);
        card.appendChild(timerEl);
        card.appendChild(btnRow);
        overlay.appendChild(card);
        document.body.appendChild(overlay);

        var intervalId = setInterval(function () {
          remain -= 1;
          if (remain <= 0) {
            clearInterval(intervalId);
            intervalId = 0;
            timerEl.textContent = "已达成完整观看条件";
            claimBtn.disabled = false;
            claimBtn.style.background = "#589e5c";
            claimBtn.style.color = "#ffffff";
            claimBtn.style.cursor = "pointer";
            claimBtn.textContent = "领取奖励";
          } else {
            timerEl.textContent = "还剩 " + remain + " 秒可领取奖励";
          }
        }, 1000);
        return;
      }
    } catch (e) {}

    sendResult(false, false, "NO_HOST", "TapTap Ad SDK unavailable");
  }
});
