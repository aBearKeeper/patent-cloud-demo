'use strict';
(() => {
  if (typeof Office !== 'undefined') {
    Office.onReady(info => {
      document.documentElement.dataset.officeHost = info.host || 'browser';
      document.documentElement.dataset.officePlatform = info.platform || 'browser';
    });
  }
})();
