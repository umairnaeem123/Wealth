/* WealthLens UI — start the application once the DOM is ready. */
(function (root) {
  'use strict';
  if (root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => root.WL.app.start());
    else root.WL.app.start();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
