let CONFIG = {
  switch_id: 0,                       // Shelly switch ID for heater control
  script_name: "heater_control",      // Name of the script to be monitored
  debug: false                        // Debug mode status
};

let checkPending = false;

function check() {
  if (checkPending) {
    Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: false });
    console.log("Script list check did not return");
    return;
  }
  checkPending = true;
  Shelly.call('Script.List', {}, function(result, err_code, err_message) {
    checkPending = false;
    if (err_code === 0 && result && result.scripts) {
      let scriptRunning = false;

      for (let i = 0; i < result.scripts.length; i++) {
        let script = result.scripts[i];
        if (script && script.name === CONFIG.script_name) {
          scriptRunning = script.running === true;
          break;
        }
      }

      if (!scriptRunning) {
        Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: false });
        if (CONFIG.debug) console.log("Heater control script missing or stopped, heater turned off");
      } else {
        if (CONFIG.debug) console.log("Heater control script is running");
      }
    } else {
      Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: false });
      console.log("Error listing scripts: " + err_message);
    }
  });
}

Timer.set(5000, true, check);