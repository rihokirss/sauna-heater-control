# Sauna Heater Control for Shelly Plus 2PM

## Overview

This repository contains two JavaScript scripts for controlling a sauna heater with a **Shelly Plus 2PM**, a **Shelly Add-on**, and two **DS18B20 temperature sensors**. Use the scripts alongside the heater's own overheat protection.

## Scripts Description

### **1. Sauna Heater Control Script (`heater_control.js`)**

This script is responsible for the real-time **monitoring and control** of the sauna heater. It continuously reads the temperature from two DS18B20 sensors placed at different locations within the sauna, ensuring safe and efficient heating.

#### **Key Features:**
- **Web UI configuration (NEW in v1.1):** For Gen3/Gen4/Pro devices, all settings are adjustable through Virtual Components in the web interface - no code editing required!
- **Automatic temperature regulation:** Maintains the sauna at a user-defined setpoint.
- **Temperature fluctuation control:** Prevents excessive temperature variations by turning the heater on/off within a defined range.
- **Overheating protection:** Automatically stops the heater if:
  - The maximum allowed temperature is exceeded.
  - The temperature difference between the two sensors exceeds a predefined safety threshold.
- **Configurable sensor failure handling:** Heating pauses at the first invalid reading. After `consecutive_null_threshold` failed checks in a row, the session ends and the indicator blinks.
- **Maximum operation time:** Prevents the sauna from running indefinitely by enforcing a hard limit on operating time.
- **User control via Shelly input:** Allows manual activation and deactivation of the sauna via a connected switch.
- **Visual status indicator:** Green LED shows sauna status (on/blinking when error).
- **Integrated safety script monitoring:** Ensures that the heater does not operate if the safety watchdog script is not running.
- **Debug mode for troubleshooting:** Provides detailed logs for system diagnostics.
- **Backward compatible:** Older devices automatically use KVS storage mode.

#### **Configurable Parameters**

**Starting from version 1.1**, the script supports **two configuration modes**:

##### **1. Virtual Components Mode (Recommended)**
For **Shelly Gen3, Gen4, and Gen2 Pro devices** (firmware >= 1.4.3), settings are automatically stored as **Virtual Components** and can be adjusted directly through the **Shelly web UI** without editing the script:

- Navigate to your Shelly device's web interface
- Go to the **"Components"** section
- Find the **"Sauna Control"** group
- Adjust settings using the interactive sliders

Available Virtual Component settings:
- **Target Temperature** (40-120°C) - Default: 80°C
- **Temperature Delta** (1-15°C) - Default: 5°C
- **Max Runtime (hours)** (1-12h) - Default: 5h
- **Sensor Diff Limit** (10-50°C) - Default: 30°C
- **Max Safety Temp** (80-150°C) - Default: 110°C
- **Sensor Fail Threshold** (1-20 attempts) - Default: 5

##### **2. KVS Storage Mode (Legacy devices)**
For **older Shelly devices** that don't support Virtual Components, settings are stored in **KVS (Key-Value Storage)**:

To modify settings:
1. Navigate to **Menu → Advanced → KVS** in the Shelly web interface
2. Find the `SaunaConfig<scriptId>` key, for example `SaunaConfig1` for script ID 1
3. Edit the JSON values
4. Restart the script to apply changes

##### **Initial Configuration (`CONFIG` object)**
All parameters with their defaults:

| Parameter | Description | Default Value |
|-----------|-------------|---------------|
| `temp_setpoint` | Target sauna temperature | `80°C` |
| `temp_delta` | Allowed temperature fluctuation before toggling the heater | `5°C` |
| `timer_on` | Maximum sauna runtime (in milliseconds) | `5 hours` |
| `switch_id` | Shelly switch ID controlling the heater | `0` |
| `greenlight_id` | Shelly switch ID controlling the indicator light | `1` |
| `input_id` | Shelly input ID for manual sauna activation | `0` |
| `thermal_runaway` | Maximum allowed temperature difference between sensors | `30°C` |
| `thermal_runaway_max` | Maximum safe temperature | `110°C` |
| `safety_script_name` | Name of the safety watchdog script | `"heater_watchdog"` |
| `consecutive_null_threshold` | Number of consecutive failed sensor checks before ending the session | `5` |
| `debug` | Enable/disable debug logs | `false` |
| `manualKVS` | Force KVS mode instead of Virtual Components | `false` |

### **2. Heater Monitoring Script (`heater_watchdog.js`)**

This script acts as a **fail-safe mechanism**, ensuring that the main control script is running and that the heater is not left on unintentionally.

#### **Functions:**
- Periodically checks whether the `heater_control` script is running.
- Turns the heater output off if the control script is missing or stopped, or the script list cannot be read.
- Provides an extra layer of **safety and reliability** by preventing unexpected heater operation.

## **Application & Use Case**

These scripts are specifically designed for **Shelly Plus 2PM** smart relays and can be used in **home automation setups** where sauna **safety, efficiency, and automation** are priorities. 

Users with **basic JavaScript knowledge** and experience with **Shelly devices** can easily modify the scripts to fit their specific needs.

## **Installation**

![Functional schematic showing the Shelly inputs and outputs, contactor coil, indicator lamp, and two DS18B20 sensors](docs/sauna-control-schematic.svg)

The diagram shows the default script configuration. Dashed lines show functional
links to the manual switch, contactor coil and status lamp. Use the equipment
manuals for the supply, contactor and heater circuits.
[Shelly Plus 2PM documentation](https://www.shelly.com/blogs/documentation/shelly-plus-2pm) ·
[Shelly Plus Add-on documentation](https://www.shelly.com/blogs/documentation/shelly-plus-add-on)

To install and use these scripts:

1. **Set up your Shelly Plus 2PM** with the necessary addons and DS18B20 temperature sensors.
2. **Customize the script configuration (`CONFIG` object)** to match your sauna setup.
   - If you change the heater output ID in the control script or KVS, use the same ID in the watchdog script.
3. **Upload the scripts to your Shelly device**:
   - Navigate to the **Shelly Script Editor** in the **Shelly web interface**.
   - Copy `heater_control.js` and `heater_watchdog.js` into separate scripts named `heater_control` and `heater_watchdog`.
   - Save and run the scripts.
4. **Configure the startup behavior**:
   - Ensure that **both scripts start automatically** when the Shelly device is powered on.
5. **Monitor the system logs** (if debug mode is enabled) to verify correct operation.

## **Customization & Troubleshooting**

### **For devices with Virtual Components:**
- **To adjust the sauna temperature:** Use the **"Target Temperature"** slider in the Shelly web UI
- **To change temperature hysteresis:** Adjust the **"Temperature Delta"** slider (1-15°C)
- **"Sensor Fail Threshold"** sets how many consecutive failed checks end the session.
- Restart the control script to apply changes.

### **For devices using KVS storage:**
- **To adjust the sauna temperature:** Modify `temp_setpoint` in the `CONFIG` object or KVS
- `consecutive_null_threshold` sets how many consecutive failed checks end the session.
- **To disable debugging messages:** Set `debug: false` in the `CONFIG` object
- Restart the script after making changes

### **General:**
- **To change how often sensor readings are checked:** Adjust the `Timer.set()` interval (default `10 seconds`)
- **To force KVS mode on newer devices:** Set `manualKVS: true` in the `CONFIG` object

## **Contributions**

Contributions and improvements are welcome! If you encounter any issues or have suggestions for enhancements, feel free to:

- **Open an issue** to report a bug or suggest a feature.
- **Submit a pull request** with code improvements or optimizations.

---
