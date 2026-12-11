(function () {
  if (TS.isAdminMode()) TS.initAdmin();
  else TS.initPublic();
})();
