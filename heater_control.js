/*
 * INITIAL CONFIGURATION SETTINGS
 * After the initial run, all settings are stored in:
 * 1) Virtual components (Gen3, Gen4, or Pro devices with FW >= 1.4.3) OR
 * 2) Shelly KVS (older devices)
 *
 * To modify settings on devices with Virtual Components:
 * - Adjust settings in the web UI and restart the script
 *
 * To modify settings on devices with KVS storage:
 * - Access Menu → Advanced → KVS on the Shelly web page
 * - Update the SaunaConfig<scriptId> key
 * - Restart the script to apply changes
 */
let CONFIG = {
  temp_setpoint: 80,            // Desired sauna temperature (°C)
  temp_delta: 5,                // Temperature change limit (°C)
  timer_on: 5 * 60 * 60 * 1000, // Maximum operating time in ms (5 hours)
  switch_id: 0,                 // Shelly switch ID for heater control
  greenlight_id: 1,             // Shelly switch ID for green light control
  input_id: 0,                  // Input ID for sauna control
  thermal_runaway: 30,          // Max allowed temperature difference (°C)
  thermal_runaway_max: 110,     // Max allowed temperature (°C)
  safety_script_name: "heater_watchdog", // Name of the watchdog script
  consecutive_null_threshold: 5, // Number of failed readings before ending the session
  debug: false,                  // Debug mode status
  manualKVS: false              // Force KVS mode (true) instead of Virtual Components (false)
};

let saunaActive = false;        // Boolean indicating if sauna control is active
let startTime = null;           // Timer tracking the start of sauna operation
let watchdogCheck = null;
let blinkTimer = null;          // Timer for blinking the green light
let consecutiveNullCount = 0;   // Counter for consecutive sensor read failures

let scriptState = {
  scriptId: Shelly.getCurrentScriptId(),
  printId: "SaunaCtrl: ",
  version: 1.1
};

/*  =========  VIRTUAL COMPONENTS & KVS FUNCTIONS  =========  */

// Define Virtual Component structure for sauna control
function defineVirtualComponents() {
  return [
    {
      type: "group", id: 200, config: {
        name: "Sauna Control"
      }
    },
    {
      type: "number", id: 200, config: {
        name: "Target Temperature",
        default_value: 80,
        min: 40,
        max: 120,
        persisted: true,
        meta: { ui: { view: "slider", unit: "°C", webIcon: 1 } }
      }
    },
    {
      type: "number", id: 201, config: {
        name: "Temperature Delta",
        default_value: 5,
        min: 1,
        max: 15,
        persisted: true,
        meta: { ui: { view: "slider", unit: "°C", webIcon: 1 } }
      }
    },
    {
      type: "number", id: 202, config: {
        name: "Max Runtime (hours)",
        default_value: 5,
        min: 1,
        max: 12,
        persisted: true,
        meta: { ui: { view: "slider", unit: "h", webIcon: 13 } }
      }
    },
    {
      type: "number", id: 203, config: {
        name: "Sensor Diff Limit",
        default_value: 30,
        min: 10,
        max: 50,
        persisted: true,
        meta: { ui: { view: "slider", unit: "°C", webIcon: 8 } }
      }
    },
    {
      type: "number", id: 204, config: {
        name: "Max Safety Temp",
        default_value: 110,
        min: 80,
        max: 150,
        persisted: true,
        meta: { ui: { view: "slider", unit: "°C", webIcon: 8 } }
      }
    },
    {
      type: "number", id: 205, config: {
        name: "Sensor Fail Threshold",
        default_value: 5,
        min: 1,
        max: 20,
        persisted: true,
        meta: { ui: { view: "slider", unit: "attempts", webIcon: 8 } }
      }
    }
  ];
}

// Check if Shelly device supports Virtual Components
function isVirtualComponentsSupported() {
  const info = Shelly.getDeviceInfo();

  if (CONFIG.manualKVS === true) {
    print(scriptState.printId, "manualKVS=true → forcing KVS mode");
    return false;
  }

  // Gen4 and Gen3 OK; Gen2 only Pro models with FW >= 1.4.3
  const gen2ok = (info.gen === 2 &&
                  (info.app || "").substring(0, 3) === "Pro" &&
                  compareVersion('1.4.3', info.ver));
  return (info.gen === 4 || info.gen === 3 || gen2ok);
}

// Compare Shelly firmware versions
function compareVersion(minVersion, currentVersion) {
  const minParts = minVersion.split('.');
  const currentParts = currentVersion.split('.');
  for (let i = 0; i < currentParts.length; i++) {
    let a = ~~currentParts[i]; // parse int
    let b = ~~minParts[i];     // parse int
    if (a > b) return true;
    if (a < b) return false;
  }
  return false;
}

// Read the six settings directly by ID. The component list can be paginated.
function loadConfigFromVC() {
  let keys = ["temp_setpoint", "temp_delta", "timer_on", "thermal_runaway",
              "thermal_runaway_max", "consecutive_null_threshold"];

  for (let i = 0; i < keys.length; i++) {
    let status = Shelly.getComponentStatus("number", 200 + i);
    if (!status || !isFiniteNumber(status.value)) {
      print(scriptState.printId, "Missing or invalid virtual setting: " + keys[i]);
      return;
    }
    CONFIG[keys[i]] = keys[i] === "timer_on" ? status.value * 60 * 60 * 1000 : status.value;
  }

  print(scriptState.printId, "Configuration loaded from Virtual Components");
  startControl();
}

// Save configuration to KVS (using short keys to stay under 255 char limit)
function saveConfigToKVS() {
  let kvsData = {
    ts: CONFIG.temp_setpoint,
    td: CONFIG.temp_delta,
    to: CONFIG.timer_on,
    si: CONFIG.switch_id,
    gi: CONFIG.greenlight_id,
    ii: CONFIG.input_id,
    tr: CONFIG.thermal_runaway,
    tm: CONFIG.thermal_runaway_max,
    sn: CONFIG.safety_script_name,
    ct: CONFIG.consecutive_null_threshold,
    db: CONFIG.debug,
    mk: CONFIG.manualKVS,
    v: scriptState.version
  };

  Shelly.call("KVS.set",
    { key: "SaunaConfig" + scriptState.scriptId, value: JSON.stringify(kvsData) },
    function (res, err, msg) {
      if (err !== 0) {
        console.log(scriptState.printId, "Failed to save config to KVS:", msg);
      } else {
        console.log(scriptState.printId, "Configuration saved to KVS");
      }
    }
  );
}

// Load configuration from KVS (supports both old long keys and new short keys)
function loadConfigFromKVS() {
  Shelly.call("KVS.Get", { key: "SaunaConfig" + scriptState.scriptId },
    function (res, err, msg) {
      if (err === -105) { // Key not found on first run
        saveConfigToKVS();
        startControl();
        return;
      }
      if (err !== 0 || !res) {
        print(scriptState.printId, "Failed to load KVS configuration:", msg);
        return;
      }

      let data = typeof res.value === "string" ? JSON.parse(res.value) : res.value;
      if (!data || typeof data !== "object") {
        print(scriptState.printId, "Invalid KVS configuration");
        return;
      }

      let keys = [
        ["temp_setpoint", "ts"], ["temp_delta", "td"], ["timer_on", "to"],
        ["switch_id", "si"], ["greenlight_id", "gi"], ["input_id", "ii"],
        ["thermal_runaway", "tr"], ["thermal_runaway_max", "tm"],
        ["safety_script_name", "sn"], ["consecutive_null_threshold", "ct"],
        ["debug", "db"]
      ];
      for (let i = 0; i < keys.length; i++) {
        let key = keys[i][0];
        let shortKey = keys[i][1];
        let value = data[shortKey] !== undefined ? data[shortKey] : data[key];
        if (value !== undefined) CONFIG[key] = value;
      }
      print(scriptState.printId, "Configuration loaded from KVS");
      startControl();
    }
  );
}

// Create missing virtual components one at a time, leaving saved values intact.
function addVirtualComponents(components) {
  if (components.length === 0) {
    setVirtualComponentGroup();
    return;
  }

  let component = components.splice(0, 1)[0];
  Shelly.call("Virtual.Add", component, function (res, err, msg, remaining) {
    if (err !== 0) {
      print(scriptState.printId, "Failed to create virtual component:", msg);
      return;
    }
    addVirtualComponents(remaining);
  }, components);
}

// Group Virtual Components together
function setVirtualComponentGroup() {
  let groupConfig = {
    id: 200,
    value: [
      "number:200",
      "number:201",
      "number:202",
      "number:203",
      "number:204",
      "number:205"
    ]
  };

  Shelly.call("Group.Set", groupConfig, function (res, err, msg) {
    if (err !== 0) {
      print(scriptState.printId, "Failed to set group config:", msg);
    } else {
      print(scriptState.printId, "Virtual components grouped successfully");
    }
    loadConfigFromVC();
  });
}

function initializeConfig() {
  if (!isVirtualComponentsSupported()) {
    print(scriptState.printId, "KVS storage mode");
    loadConfigFromKVS();
    return;
  }

  print(scriptState.printId, "Virtual Components mode");
  let definitions = defineVirtualComponents();
  let missing = [];
  for (let i = 0; i < definitions.length; i++) {
    let component = definitions[i];
    if (!Shelly.getComponentStatus(component.type, component.id)) {
      missing.push(component);
    }
  }

  if (missing.length > 0) {
    addVirtualComponents(missing);
  } else {
    loadConfigFromVC();
  }
}

/*  =========  END: VIRTUAL COMPONENTS & KVS FUNCTIONS  =========  */

function isFiniteNumber(value) {
  // Subtracting a non-finite number from itself does not produce zero.
  return typeof value === "number" && value - value === 0;
}

function getSensorTemp(sensorId) {
  let sensor = Shelly.getComponentStatus("Temperature", sensorId);
  if (!sensor || (sensor.errors && sensor.errors.length > 0)) return null;
  return isFiniteNumber(sensor.tC) ? sensor.tC : null;
}

function stopWithError(message) {
  Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: false });
  saunaActive = false;
  startTime = null;
  console.log("ERROR: Heater stopped. " + message);
  startBlinkingGreenLight();
}

// Function to start blinking the green light
function startBlinkingGreenLight() {
  if (blinkTimer === null) {
    blinkTimer = Timer.set(1000, true, function() {
      let light = Shelly.getComponentStatus("Switch", CONFIG.greenlight_id);
      if (light) Shelly.call("Switch.Set", { id: CONFIG.greenlight_id, on: !light.output });
    });
    if (CONFIG.debug) console.log("DEBUG: Green light started blinking.");
  }
}

// Function to stop blinking the green light
function stopBlinkingGreenLight() {
  if (blinkTimer !== null) {
    Timer.clear(blinkTimer);
    blinkTimer = null;
    Shelly.call("Switch.Set", { id: CONFIG.greenlight_id, on: false });
    if (CONFIG.debug) console.log("DEBUG: Green light blinking stopped.");
  }
}

// Use a fresh watchdog result for each control cycle before allowing heat.
function ControlSauna() {
  if (watchdogCheck !== null) {
    watchdogCheck.expired = true;
    stopWithError("Safety script check did not return.");
    return;
  }
  watchdogCheck = { expired: false };
  Shelly.call("Script.List", {}, function (result, err, msg) {
    let expired = watchdogCheck.expired;
    watchdogCheck = null;
    if (expired) return;
    if (err !== 0 || !result || !result.scripts) {
      stopWithError("Failed to list scripts: " + msg);
      return;
    }

    for (let i = 0; i < result.scripts.length; i++) {
      let script = result.scripts[i];
      if (script && script.name === CONFIG.safety_script_name && script.running === true) {
        regulateTemperature();
        return;
      }
    }
    stopWithError("Safety script '" + CONFIG.safety_script_name + "' is missing or stopped.");
  });
}

function regulateTemperature() {
  let heater = Shelly.getComponentStatus("Switch", CONFIG.switch_id);
  if (!heater) {
    stopWithError("Heater output is unavailable.");
    return;
  }

  let timeActive = Date.now() - startTime;
  if (saunaActive && timeActive >= CONFIG.timer_on) {
    saunaActive = false;
    startTime = null;
    Shelly.call("Switch.Set", { id: CONFIG.greenlight_id, on: false });
  }

  let temp1 = getSensorTemp(100);
  let temp2 = getSensorTemp(101);
  if ((temp1 !== null && temp1 > CONFIG.thermal_runaway_max) ||
      (temp2 !== null && temp2 > CONFIG.thermal_runaway_max)) {
    stopWithError("Max allowed temperature exceeded. Readings: " + temp1 + ", " + temp2);
    return;
  }

  if (temp1 === null || temp2 === null) {
    consecutiveNullCount++;
    if (consecutiveNullCount >= CONFIG.consecutive_null_threshold) {
      stopWithError("Missing sensor data for " + consecutiveNullCount + " consecutive readings.");
    } else if (heater.output) {
      Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: false });
    }
    return;
  }
  consecutiveNullCount = 0;

  if (Math.abs(temp1 - temp2) > CONFIG.thermal_runaway) {
    stopWithError("Sensor temperature difference exceeded the limit. Readings: " + temp1 + ", " + temp2);
    return;
  }
  stopBlinkingGreenLight();

  let maxTemp = Math.max(temp1, temp2);
  if (heater.output && (!saunaActive || maxTemp >= CONFIG.temp_setpoint)) {
    Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: false });
  } else if (!heater.output && saunaActive && maxTemp < CONFIG.temp_setpoint - CONFIG.temp_delta) {
    Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: true });
  }

  if (CONFIG.debug) {
    console.log("Heater active: " + heater.output);
    console.log("Sauna active (s): " + (saunaActive ? Math.round(timeActive / 1000) : 0));
    console.log("Temp1: " + temp1 + ", Temp2: " + temp2);
  }
}

/*  =========  EVENT HANDLERS & INITIALIZATION  =========  */

function handleInput(event) {
  if (!event.info || typeof event.info.event === "undefined") return;
  if (event.info.component !== "input:" + JSON.stringify(CONFIG.input_id)) return;

  saunaActive = !!event.info.state;
  if (saunaActive) stopBlinkingGreenLight();
  startTime = saunaActive ? Date.now() : null;
  Shelly.call("Switch.Set", { id: CONFIG.greenlight_id, on: saunaActive });
  if (CONFIG.debug) console.log(saunaActive ? "Sauna activated" : "Sauna deactivated");
}

// Check if temperature sensors are connected
function checkSensors() {
  let sensor1 = Shelly.getComponentStatus('Temperature', 100);
  let sensor2 = Shelly.getComponentStatus('Temperature', 101);

  if (sensor1 === null || sensor1 === undefined) {
    console.log("WARNING: Temperature sensor #100 not found! Please connect DS18B20 sensor.");
  }
  if (sensor2 === null || sensor2 === undefined) {
    console.log("WARNING: Temperature sensor #101 not found! Please connect DS18B20 sensor.");
  }
  if ((sensor1 === null || sensor1 === undefined) && (sensor2 === null || sensor2 === undefined)) {
    console.log("ERROR: No temperature sensors detected! Script will not function properly without sensors.");
  }
}

function isComponentId(id) {
  return isFiniteNumber(id) && id >= 0 && Math.floor(id) === id;
}

function startControl() {
  if (!isComponentId(CONFIG.switch_id) || !isComponentId(CONFIG.greenlight_id) ||
      !isComponentId(CONFIG.input_id) || CONFIG.switch_id === CONFIG.greenlight_id ||
      !Shelly.getComponentStatus("Switch", CONFIG.switch_id) ||
      !Shelly.getComponentStatus("Switch", CONFIG.greenlight_id) ||
      !Shelly.getComponentStatus("Input", CONFIG.input_id)) {
    print(scriptState.printId, "Invalid switch or input configuration");
    return;
  }

  // A restarted script has no active heating session.
  Shelly.call("Switch.Set", { id: CONFIG.switch_id, on: false });

  if (!isFiniteNumber(CONFIG.timer_on) || CONFIG.timer_on <= 0 ||
      !isFiniteNumber(CONFIG.temp_setpoint) || CONFIG.temp_setpoint <= 0 ||
      !isFiniteNumber(CONFIG.temp_delta) || CONFIG.temp_delta < 0 ||
      !isFiniteNumber(CONFIG.thermal_runaway) || CONFIG.thermal_runaway < 0 ||
      !isFiniteNumber(CONFIG.thermal_runaway_max) || CONFIG.thermal_runaway_max <= 0 ||
      !isComponentId(CONFIG.consecutive_null_threshold) || CONFIG.consecutive_null_threshold < 1 ||
      typeof CONFIG.safety_script_name !== "string" || CONFIG.safety_script_name === "") {
    print(scriptState.printId, "Invalid temperature, runtime, sensor threshold or watchdog configuration");
    return;
  }

  let heaterConfig = {
    auto_off_delay: CONFIG.timer_on / 1000,
    auto_off: true,
    auto_on: false,
    in_mode: "detached",
    initial_state: "off"
  };
  Shelly.call("Switch.SetConfig", { id: CONFIG.switch_id, config: heaterConfig },
    function (res, err, msg) {
      if (err !== 0) {
        print(scriptState.printId, "Failed to configure heater output:", msg);
        return;
      }
      Shelly.call("Switch.SetConfig", {
        id: CONFIG.greenlight_id, config: { in_mode: "detached", initial_state: "off" }
      });
      Shelly.addEventHandler(handleInput);
      Timer.set(2000, false, checkSensors);
      Timer.set(10000, true, ControlSauna);
      print(scriptState.printId, "Sauna heater control script v" + scriptState.version + " started");
    }
  );
}

initializeConfig();
