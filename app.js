(function () {
  "use strict";

  var inputEl = document.getElementById("transit-input");
  var includeJsonEl = document.getElementById("include-json");
  var convertBtn = document.getElementById("convert");
  var statusEl = document.getElementById("status");
  var ednOutEl = document.getElementById("edn-output");
  var jsonOutEl = document.getElementById("json-output");
  var jsonBlockEl = document.getElementById("json-block");
  var copyEdnBtn = document.getElementById("copy-edn");
  var copyJsonBtn = document.getElementById("copy-json");
  var loadExampleBtn = document.getElementById("load-example");
  var loadFileBtn = document.getElementById("load-file");
  var fileInputEl = document.getElementById("file-input");

  var transitApi =
    (typeof transit !== "undefined" && transit) ||
    (typeof com !== "undefined" && com.cognitect && com.cognitect.transit) ||
    null;

  var transitReady = transitApi && typeof transitApi.reader === "function";

  var exampleTransit = [
    "^ ",
    "~:user/id", 42,
    "~:user/name", "Ada Lovelace",
    "~:roles", ["~#set", ["~:admin", "~:editor"]],
    "~:meta", [
      "^ ",
      "~:created-at", "~m1700000000000",
      "~:active?", true
    ]
  ];

  if (!transitReady) {
    setStatus("Transit library failed to load. Check your network and reload.", true);
    convertBtn.disabled = true;
    return;
  }

  function setStatus(message, isError) {
    statusEl.textContent = message || "";
    statusEl.classList.toggle("error", Boolean(isError));
  }

  function escapeEdnString(value) {
    return value
      .replace(/\\/g, "\\\\")
      .replace(/\"/g, "\\\"")
      .replace(/\n/g, "\\n")
      .replace(/\r/g, "\\r")
      .replace(/\t/g, "\\t");
  }

  function tryKeywordToName(value) {
    if (!transitApi.isKeyword(value)) {
      return null;
    }
    var text = String(value);
    return text.charAt(0) === ":" ? text.slice(1) : text;
  }

  function mapEntries(mapValue) {
    var entries = [];
    mapValue.forEach(function (v, k) {
      entries.push([k, v]);
    });
    return entries;
  }

  function setValues(setValue) {
    var values = [];
    setValue.forEach(function (v) {
      values.push(v);
    });
    return values;
  }

  function isPlainObject(value) {
    if (value === null || typeof value !== "object") {
      return false;
    }
    return Object.getPrototypeOf(value) === Object.prototype;
  }

  function indent(level) {
    return "  ".repeat(level);
  }

  function taggedToEdn(tag, rep, level) {
    if (tag === "n") {
      return String(rep) + "N";
    }
    if (tag === "f") {
      return String(rep) + "M";
    }
    if (tag === "list") {
      if (!Array.isArray(rep)) {
        return "#list " + toEdn(rep, level);
      }
      return "(" + rep.map(function (v) { return toEdn(v, level); }).join(" ") + ")";
    }
    if (tag === "'") {
      return "'" + toEdn(rep, level);
    }
    if (tag === "r") {
      return "#uri \"" + escapeEdnString(String(rep)) + "\"";
    }
    if (tag === "link") {
      return "#link " + toEdn(rep, level);
    }
    if (tag === "array") {
      return Array.isArray(rep)
        ? "[" + rep.map(function (v) { return toEdn(v, level); }).join(" ") + "]"
        : "#array " + toEdn(rep, level);
    }
    return "#" + tag + " " + toEdn(rep, level);
  }

  function mapToEdn(mapValue, level) {
    var entries = mapEntries(mapValue);
    if (entries.length === 0) {
      return "{}";
    }
    var inner = entries.map(function (pair) {
      return indent(level + 1) + toEdn(pair[0], level + 1) + " " + toEdn(pair[1], level + 1);
    });
    return "{\n" + inner.join("\n") + "\n" + indent(level) + "}";
  }

  function arrayToEdn(arrayValue, level) {
    if (arrayValue.length === 0) {
      return "[]";
    }
    var simple = arrayValue.every(function (item) {
      return item === null || typeof item !== "object";
    });
    if (simple && arrayValue.length <= 10) {
      return "[" + arrayValue.map(function (v) { return toEdn(v, level); }).join(" ") + "]";
    }
    var lines = arrayValue.map(function (item) {
      return indent(level + 1) + toEdn(item, level + 1);
    });
    return "[\n" + lines.join("\n") + "\n" + indent(level) + "]";
  }

  function toEdn(value, level) {
    if (value === null) {
      return "nil";
    }
    if (typeof value === "string") {
      return "\"" + escapeEdnString(value) + "\"";
    }
    if (typeof value === "number") {
      if (Number.isNaN(value)) {
        return "##NaN";
      }
      if (value === Infinity) {
        return "##Inf";
      }
      if (value === -Infinity) {
        return "##-Inf";
      }
      return String(value);
    }
    if (typeof value === "boolean") {
      return value ? "true" : "false";
    }
    if (transitApi.isKeyword(value) || transitApi.isSymbol(value)) {
      return String(value);
    }
    if (transitApi.isUUID(value)) {
      return "#uuid \"" + String(value) + "\"";
    }
    if (transitApi.isBinary(value)) {
      return "#base64 \"" + escapeEdnString(String(value)) + "\"";
    }
    if (value instanceof Date) {
      return "#inst \"" + value.toISOString() + "\"";
    }
    if (transitApi.isSet(value)) {
      var vals = setValues(value);
      return vals.length === 0
        ? "#{}"
        : "#{" + vals.map(function (v) { return toEdn(v, level); }).join(" ") + "}";
    }
    if (transitApi.isMap(value)) {
      return mapToEdn(value, level);
    }
    if (transitApi.isTaggedValue(value)) {
      return taggedToEdn(value.tag, value.rep, level);
    }
    if (Array.isArray(value)) {
      return arrayToEdn(value, level);
    }
    if (isPlainObject(value)) {
      var keys = Object.keys(value);
      if (keys.length === 0) {
        return "{}";
      }
      var row = keys.map(function (k) {
        return indent(level + 1) + "\"" + escapeEdnString(k) + "\" " + toEdn(value[k], level + 1);
      });
      return "{\n" + row.join("\n") + "\n" + indent(level) + "}";
    }
    return "#js \"" + escapeEdnString(String(value)) + "\"";
  }

  function jsKey(value) {
    var keywordName = tryKeywordToName(value);
    if (keywordName !== null) {
      return keywordName;
    }
    if (transitApi.isSymbol(value)) {
      return String(value);
    }
    if (typeof value === "string") {
      return value;
    }
    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }
    return JSON.stringify(toJsEquivalent(value));
  }

  function toJsEquivalent(value) {
    if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      return value;
    }
    if (transitApi.isKeyword(value)) {
      return tryKeywordToName(value);
    }
    if (transitApi.isSymbol(value)) {
      return String(value);
    }
    if (transitApi.isUUID(value)) {
      return String(value);
    }
    if (transitApi.isBinary(value)) {
      return String(value);
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
    if (transitApi.isSet(value)) {
      return setValues(value).map(toJsEquivalent);
    }
    if (transitApi.isMap(value)) {
      var out = {};
      mapEntries(value).forEach(function (pair) {
        out[jsKey(pair[0])] = toJsEquivalent(pair[1]);
      });
      return out;
    }
    if (Array.isArray(value)) {
      return value.map(toJsEquivalent);
    }
    if (transitApi.isTaggedValue(value)) {
      if (value.tag === "n" || value.tag === "f") {
        return String(value.rep);
      }
      if (value.tag === "list" || value.tag === "array") {
        return Array.isArray(value.rep) ? value.rep.map(toJsEquivalent) : toJsEquivalent(value.rep);
      }
      if (value.tag === "'") {
        return toJsEquivalent(value.rep);
      }
      if (value.tag === "r") {
        return String(value.rep);
      }
      return {
        $tag: value.tag,
        $rep: toJsEquivalent(value.rep)
      };
    }
    if (isPlainObject(value)) {
      var clone = {};
      Object.keys(value).forEach(function (k) {
        clone[k] = toJsEquivalent(value[k]);
      });
      return clone;
    }
    return String(value);
  }

  function convert() {
    var inputText = inputEl.value.trim();
    if (!inputText) {
      setStatus("Paste Transit JSON first.", true);
      return;
    }

    try {
      var reader = transitApi.reader("json");
      var parsed = reader.read(inputText);
      var ednText = toEdn(parsed, 0);
      ednOutEl.textContent = ednText;

      if (includeJsonEl.checked) {
        var jsValue = toJsEquivalent(parsed);
        jsonOutEl.textContent = JSON.stringify(jsValue, null, 2);
        jsonBlockEl.classList.remove("hidden");
      } else {
        jsonOutEl.textContent = "";
        jsonBlockEl.classList.add("hidden");
      }

      setStatus("Converted successfully.", false);
    } catch (error) {
      ednOutEl.textContent = "";
      jsonOutEl.textContent = "";
      jsonBlockEl.classList.add("hidden");
      setStatus("Could not parse Transit JSON: " + error.message, true);
    }
  }

  function copyText(value, label) {
    if (!value) {
      setStatus("Nothing to copy from " + label + ".", true);
      return;
    }
    navigator.clipboard.writeText(value)
      .then(function () {
        setStatus("Copied " + label + " to clipboard.", false);
      })
      .catch(function (error) {
        setStatus("Copy failed: " + error.message, true);
      });
  }

  function readSelectedFile(file) {
    if (!file) {
      return;
    }
    var reader = new FileReader();
    reader.onload = function (event) {
      var text = event.target && typeof event.target.result === "string"
        ? event.target.result
        : "";
      inputEl.value = text;
      setStatus("Loaded " + file.name + ".", false);
    };
    reader.onerror = function () {
      setStatus("Could not read file.", true);
    };
    reader.readAsText(file);
  }

  convertBtn.addEventListener("click", convert);

  inputEl.addEventListener("keydown", function (event) {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      convert();
    }
  });

  loadExampleBtn.addEventListener("click", function () {
    inputEl.value = JSON.stringify(exampleTransit, null, 2);
    setStatus("Example loaded. Press Convert.", false);
  });

  loadFileBtn.addEventListener("click", function () {
    fileInputEl.click();
  });

  fileInputEl.addEventListener("change", function () {
    if (fileInputEl.files && fileInputEl.files.length > 0) {
      readSelectedFile(fileInputEl.files[0]);
      fileInputEl.value = "";
    }
  });

  copyEdnBtn.addEventListener("click", function () {
    copyText(ednOutEl.textContent, "EDN");
  });

  copyJsonBtn.addEventListener("click", function () {
    copyText(jsonOutEl.textContent, "JSON equivalent");
  });
})();
