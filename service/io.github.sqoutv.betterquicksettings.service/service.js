/**
 * Elevated Luna Service Bridge Proxy for Better Quick Settings (LG webOS).
 * Forwards whitelisted private-bus calls to com.webos.settingsservice and
 * com.webos.service.eim on behalf of the WebAppMgr overlay frontend.
 */
'use strict';

var execFile = require('child_process').execFile;
var Service = require('webos-service');
var service = new Service('io.github.sqoutv.betterquicksettings.service');

var ALLOWED_SETTINGS_METHODS = {
  getSystemSettings: true,
  setSystemSettings: true,
  getSystemSettingValues: true
};

service.register('ping', function (message) {
  var uid = typeof process.getuid === 'function' ? process.getuid() : -1;
  message.respond({
    returnValue: true,
    uid: uid
  });
  // If spawned un-elevated right after .ipk install, exit after responding so
  // ls-hubd respawns the service as root once elevate-service has run.
  if (uid !== 0 && uid !== -1) {
    setTimeout(function () {
      process.exit(0);
    }, 50);
  }
});

service.register('settings', function (message) {
  var payload = message.payload || {};
  var method = payload.method;
  var params = payload.params || {};

  if (!Object.prototype.hasOwnProperty.call(ALLOWED_SETTINGS_METHODS, method)) {
    message.respond({
      returnValue: false,
      errorText: 'Method not allowed: ' + String(method)
    });
    return;
  }

  // Use a one-shot LS2 client on webOS 26. The shared Node connection can
  // disappear before a settings response reaches the overlay on this firmware.
  var uri = 'luna://com.webos.settingsservice/' + method;
  execFile('/usr/bin/luna-send', ['-n', '1', uri, JSON.stringify(params)], {
    timeout: 2400,
    maxBuffer: 1024 * 1024
  }, function (error, stdout) {
    var response;
    if (!error) {
      try {
        response = JSON.parse(stdout);
      } catch (parseError) {
        response = null;
      }
    }
    if (response && typeof response.returnValue === 'boolean') {
      message.respond(response);
    } else {
      message.respond({
        returnValue: false,
        errorText: error && error.killed ? 'Timeout: ' + uri : 'Invalid response from ' + uri
      });
    }
  });
});

service.register('eim', function (message) {
  service.call('luna://com.webos.service.eim/getAllInputStatus', {}, function (res) {
    if (res && res.payload) {
      message.respond(res.payload);
    } else {
      message.respond({
        returnValue: false,
        errorText: 'Empty response from com.webos.service.eim'
      });
    }
  });
});
