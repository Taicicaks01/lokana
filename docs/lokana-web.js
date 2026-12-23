'use strict';

(() => {
  const UUID = {
    service: '6c6f6b61-0000-4c4b-8000-6c6f6b616e61',
    rx: '6c6f6b61-0001-4c4b-8000-6c6f6b616e61',
    tx: '6c6f6b61-0002-4c4b-8000-6c6f6b616e61',
  };
  const TYPE = {
    hello: 0x00, timeSync: 0x01, deviceInfo: 0x02, settings: 0x03, ota: 0x04, ack: 0x05,
    notif: 0x10, nav: 0x11, findKeys: 0x20, findPhone: 0x21, expression: 0x22, dice: 0x23,
    goto: 0x24, customText: 0x30, bitmap: 0x31, anim: 0x32, screen: 0x33, textSlot: 0x34,
  };
  const CAP = { notif: 1 << 0, nav: 1 << 1, bitmap: 1 << 5, ota: 1 << 6, buzzer: 1 << 9, dice: 1 << 10,
    findPhone: 1 << 11, anim: 1 << 12, screen: 1 << 13, textSlot: 1 << 14 };
  const MAX_PAYLOAD = 1200;
  const ACK_TIMEOUT_MS = 2000;
  const MAX_RETRIES = 3;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const ui = {
    state: $('#connection-state'), label: $('#connection-label'), connect: $('#connect-button'),
    disconnect: $('#disconnect-button'), title: $('#device-title'), summary: $('#device-summary'),
    meta: $('#device-meta'), log: $('#log'), toast: $('#toast'), iosHelp: $('#ios-help'),
  };

  let device = null;
  let rx = null;
  let tx = null;
  let connectionGeneration = 0;
  let receiveBuffer = [];
  let seq = 0;
  let sendQueue = Promise.resolve();
  let settings = null;
  let info = null;
  let activeImage = null;
  let imageSlotInfo = [];
  let textSlots = new Map();
  let screenActive = false;
  let screenFrameAvailable = false;
  let screenKeepAlive = null;
  let currentFindPhone = false;
  let currentFindKeys = false;
  let manualNotifId = 0;
  let toastTimer = null;
  let firmware = null;
  let otaWakeLock = null;

  function log(message) {
    const now = new Date().toLocaleTimeString();
    const lines = ui.log.textContent ? ui.log.textContent.split('\n') : [];
    lines.push(`[${now}] ${message}`);
    ui.log.textContent = lines.slice(-180).join('\n');
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  function toast(message) {
    ui.toast.textContent = message;
    ui.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 3200);
  }

  function setStatus(message, ready = false, busy = false) {
    ui.label.textContent = message;
    ui.state.classList.toggle('ready', ready);
    ui.connect.disabled = ready || busy || !hasWebBluetooth();
    ui.disconnect.disabled = !ready;
  }

  function hasWebBluetooth() {
    return !!navigator.bluetooth && typeof navigator.bluetooth.requestDevice === 'function';
  }

  function isAppleMobile() {
    const userAgent = navigator.userAgent || '';
    return /iPhone|iPad|iPod/.test(userAgent) ||
      (userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  }

  function connectionErrorMessage(error) {
    switch (error?.name) {
      case 'AbortError':
        return 'Permintaan Bluetooth dibatalkan. Tekan Sambungkan untuk mencoba lagi.';
      case 'NotFoundError':
        return 'Lokana tidak dipilih atau tidak ditemukan. Pastikan Lokana menyala dan tidak tersambung ke perangkat lain.';
      case 'NotAllowedError':
        return 'Akses Bluetooth ditolak atau dibatalkan. Izinkan akses di Bluefy lalu coba lagi.';
      case 'SecurityError':
        return 'Browser memblokir Bluetooth. Buka halaman HTTPS langsung di Bluefy.';
      case 'NotSupportedError':
        return 'Browser ini tidak mendukung Web Bluetooth untuk Lokana. Gunakan Bluefy di iPhone.';
      case 'InvalidStateError':
        return 'Bluetooth belum siap. Pastikan Bluetooth iPhone aktif, lalu coba lagi.';
      case 'NetworkError':
        return 'Koneksi BLE gagal. Pastikan Lokana dekat dan tidak sedang tersambung ke aplikasi lain.';
      default:
        return error?.message || 'Terjadi kesalahan Bluetooth yang tidak diketahui.';
    }
  }

  function readU16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
  }

  function readU32(bytes, offset) {
    return (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>> 0;
  }

  function encodeFrame(type, frameSeq, payload) {
    if (payload.length > MAX_PAYLOAD) throw new Error('Payload melebihi 1200 byte.');
    const frame = new Uint8Array(4 + payload.length);
    frame[0] = type;
    frame[1] = frameSeq;
    frame[2] = payload.length & 0xff;
    frame[3] = payload.length >> 8;
    frame.set(payload, 4);
    return frame;
  }

  function makeWriter() {
    const bytes = [];
    return {
      u8(value) { bytes.push(value & 0xff); return this; },
      u16(value) { this.u8(value); this.u8(value >> 8); return this; },
      i16(value) { return this.u16(value & 0xffff); },
      u32(value) { this.u16(value & 0xffff); this.u16(value >>> 16); return this; },
      str(value, max = 255) {
        const parts = [];
        let length = 0;
        for (const char of String(value)) {
          const bytes = encoder.encode(char);
          if (length + bytes.length > max) break;
          parts.push(bytes);
          length += bytes.length;
        }
        const data = new Uint8Array(length);
        let offset = 0;
        for (const part of parts) {
          data.set(part, offset);
          offset += part.length;
        }
        this.u8(data.length);
        bytes.push(...data);
        return this;
      },
      raw(data) { bytes.push(...data); return this; },
      done() { return Uint8Array.from(bytes); },
    };
  }

  function decodeAsciiForOled(value) {
    const replacements = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...' };
    const normalized = String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    let result = '';
    for (const char of normalized) {
      if (char === '\n' || (char.codePointAt(0) >= 32 && char.codePointAt(0) < 127)) result += char;
      else if (replacements[char]) result += replacements[char];
      else result += '?';
    }
    return result;
  }

  function nextSeq() {
    seq = seq >= 255 ? 1 : seq + 1;
    return seq;
  }

  async function writeFrame(frame) {
    if (!rx) throw new Error('BLE RX belum siap.');
    const maxLength = Number.isInteger(rx.maxValueLength) && rx.maxValueLength > 0
      ? Math.min(rx.maxValueLength, 244) : 20;
    for (let offset = 0; offset < frame.length; offset += maxLength) {
      const part = frame.slice(offset, Math.min(offset + maxLength, frame.length));
      if (typeof rx.writeValueWithResponse === 'function') {
        await rx.writeValueWithResponse(part);
      } else if (typeof rx.writeValue === 'function') {
        await rx.writeValue(part);
      } else {
        throw new Error('Browser ini tidak menyediakan penulisan karakteristik BLE.');
      }
    }
  }

  function waitForAck(frameSeq, type, generation) {
    let resolveAck, rejectAck;
    const promise = new Promise((resolve, reject) => {
      resolveAck = resolve;
      rejectAck = reject;
    });
    pendingAcks.set(frameSeq, {
      type, generation,
      resolve: resolveAck,
      reject: rejectAck,
    });
    return promise;
  }
  const pendingAcks = new Map();

  function send(type, payload, { ack = true } = {}) {
    const task = async () => {
      if (!rx) throw new Error('Belum tersambung ke Lokana.');
      const frameSeq = ack ? nextSeq() : 0;
      const frame = encodeFrame(type, frameSeq, payload);
      if (!ack) {
        await writeFrame(frame);
        return 0;
      }

      const generation = connectionGeneration;
      const ackTimeout = type === TYPE.ota && payload[0] === 2 ? 15000 : ACK_TIMEOUT_MS;
      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        if (!rx || generation !== connectionGeneration) throw new Error('Koneksi terputus.');
        const ackResult = waitForAck(frameSeq, type, generation);
        ackResult.catch(() => {});
        try {
          await writeFrame(frame);
        } catch (error) {
          const pending = pendingAcks.get(frameSeq);
          if (pending) {
            pendingAcks.delete(frameSeq);
            pending.reject(error);
          }
          throw error;
        }
        let timeout;
        try {
          return await Promise.race([
            ackResult,
            new Promise((_, reject) => {
              timeout = setTimeout(() => reject(new Error('ACK_TIMEOUT')), ackTimeout);
            }),
          ]);
        } catch (error) {
          if (error.message !== 'ACK_TIMEOUT' || attempt === MAX_RETRIES) {
            pendingAcks.delete(frameSeq);
            throw error;
          }
          pendingAcks.delete(frameSeq);
          log(`ACK timeout untuk 0x${type.toString(16)}; ulang ${attempt + 1}/${MAX_RETRIES}.`);
        } finally {
          clearTimeout(timeout);
        }
      }
      throw new Error('ACK tidak diterima.');
    };

    const result = sendQueue.then(task, task);
    sendQueue = result.catch(() => {});
    return result;
  }

  function statusName(status) {
    return ['OK', 'UNKNOWN_TYPE', 'BAD_PAYLOAD', 'BUSY', 'NOT_SUPPORTED', 'NOT_ALLOWED', 'ERROR'][status] ||
      `status ${status}`;
  }

  function handleAck(frameSeq, payload) {
    const pending = pendingAcks.get(frameSeq);
    if (!pending || payload.length < 2 || payload[0] !== pending.type) return;
    pendingAcks.delete(frameSeq);
    pending.resolve(payload[1]);
  }

  function readLengthString(bytes, cursor, max = bytes.length) {
    if (cursor.offset >= max) throw new Error('String protokol terpotong.');
    const length = bytes[cursor.offset++];
    if (cursor.offset + length > max) throw new Error('String protokol terpotong.');
    const value = decoder.decode(bytes.subarray(cursor.offset, cursor.offset + length));
    cursor.offset += length;
    return value;
  }

  function parseDeviceInfo(payload) {
    const cursor = { offset: 0 };
    if (payload.length < 2) throw new Error('DEVICE_INFO terlalu pendek.');
    const proto = payload[cursor.offset++];
    const type = payload[cursor.offset++];
    const version = readLengthString(payload, cursor);
    if (cursor.offset + 10 > payload.length) throw new Error('DEVICE_INFO terpotong.');
    const width = readU16(payload, cursor.offset); cursor.offset += 2;
    const height = readU16(payload, cursor.offset); cursor.offset += 2;
    const battery = payload[cursor.offset++];
    const flags = payload[cursor.offset++];
    const caps = readU32(payload, cursor.offset); cursor.offset += 4;
    const name = readLengthString(payload, cursor);
    const batteryMv = cursor.offset + 2 <= payload.length ? readU16(payload, cursor.offset) : null;
    return { proto, type, version, width, height, battery, flags, caps, name, batteryMv };
  }

  function parseSettings(payload) {
    if (!payload.length || payload[0] !== 2) return;
    const next = {};
    let offset = 1;
    while (offset + 2 <= payload.length) {
      const key = payload[offset++];
      const length = payload[offset++];
      if (offset + length > payload.length) throw new Error('SETTINGS REPORT terpotong.');
      const value = payload.slice(offset, offset + length);
      offset += length;
      if (!value.length && key !== 5) continue;
      switch (key) {
        case 1: next.brightness = value[0]; break;
        case 2: next.sound = value[0] !== 0; break;
        case 3: next.screenTimeout = value.length > 1 ? value[0] | (value[1] << 8) : value[0]; break;
        case 4: next.flip = value[0] !== 0; break;
        case 5: next.deviceName = decoder.decode(value); break;
        case 6: next.buttonEvents = value[0] !== 0; break;
        case 7: next.notifPopup = value[0]; break;
        case 8: next.bootGuide = value[0] !== 0; break;
        case 9: next.leaveAlert = value[0] !== 0; break;
        case 10: next.clockStyle = value[0]; break;
      }
    }
    settings = { ...(settings || {}), ...next };
    renderSettings();
    log('SETTINGS REPORT diterima.');
  }

  function renderDevice() {
    if (!info) return;
    ui.title.textContent = info.name || device?.name || 'Lokana';
    const batteryText = info.battery === 255 ? (info.flags & 1 ? 'USB / tidak diketahui' : 'tidak diketahui') :
      `${info.battery}%${info.batteryMv ? ` · ${info.batteryMv} mV` : ''}`;
    ui.summary.textContent = `Lokana OS ${info.version} · ${info.width}×${info.height} · Baterai ${batteryText}`;
    ui.meta.textContent = `Protokol ${info.proto} · ${info.flags & 8 ? 'Mengisi daya' : info.flags & 1 ? 'Daya luar' : 'Baterai'}\nKemampuan 0x${info.caps.toString(16)}`;
    for (const [selector, cap] of [
      ['#roll-dice-button', CAP.dice], ['#find-phone-button', CAP.findPhone],
      ['#screen-start', CAP.screen], ['#screen-capture', CAP.screen],
      ['#screen-stop', CAP.screen], ['#screen-save', CAP.screen], ['#refresh-image-slots', CAP.anim],
      ['#refresh-text-slots', CAP.textSlot], ['#install-firmware', CAP.ota],
      ['#send-manual-notif', CAP.notif], ['#clear-manual-notif', CAP.notif],
      ['#send-manual-nav', CAP.nav], ['#stop-manual-nav', CAP.nav],
    ]) {
      const element = $(selector);
      if (element && rx) element.disabled = (info.caps & cap) === 0;
    }
    $('#text-slots').innerHTML = info.caps & CAP.textSlot
      ? '<p class="muted">Tekan “Muat ulang” untuk membaca slot dari Lokana.</p>'
      : '<p class="muted">Slot teks perlu firmware dengan kemampuan TEXT_SLOT.</p>';
    $('#image-slots').innerHTML = info.caps & CAP.anim
      ? '<p class="muted">Tekan “Muat galeri” untuk membaca slot dari Lokana.</p>'
      : '<p class="muted">Galeri memerlukan firmware dengan kemampuan ANIM.</p>';
    $('#find-keys-button').disabled = !rx || (info.caps & CAP.buzzer) === 0;
    $('#roll-dice-button').disabled = !rx || (info.caps & CAP.dice) === 0;
    $('#install-firmware').disabled = !rx || !firmware || (info.caps & CAP.ota) === 0;
    $('#send-image-button').disabled = !rx || !activeImage || (info.caps & CAP.bitmap) === 0;
    $('#save-image-button').disabled = !rx || !activeImage || (info.caps & CAP.bitmap) === 0;
    $('#screen-save').disabled = !rx || !screenFrameAvailable || (info.caps & CAP.screen) === 0;
    $('#screen-save').disabled = !rx || !screenFrameAvailable || (info.caps & CAP.screen) === 0;
    for (const button of $$('.expression')) button.disabled = !rx;
  }

  function renderSettings() {
    if (!settings) return;
    const put = (id, value) => { if (value !== undefined) $(id).value = String(value); };
    put('#setting-brightness', settings.brightness);
    put('#setting-timeout', settings.screenTimeout);
    put('#setting-clock', settings.clockStyle);
    put('#setting-name', settings.deviceName);
    put('#setting-notif-popup', settings.notifPopup);
    if (settings.sound !== undefined) $('#setting-sound').checked = settings.sound;
    if (settings.flip !== undefined) $('#setting-flip').checked = settings.flip;
    for (const [key, selector] of [['bootGuide', '#setting-guide'], ['leaveAlert', '#setting-leave']]) {
      const input = $(selector);
      input.disabled = settings[key] === undefined;
      input.checked = settings[key] === true;
      input.closest('label').title = settings[key] === undefined ? 'Tidak didukung firmware ini.' : '';
    }
    $('#setting-clock').disabled = settings.clockStyle === undefined;
    $('#setting-notif-popup').disabled = settings.notifPopup === undefined;
  }

  function setReady(ready) {
    setStatus(ready ? `Tersambung${device?.name ? ` · ${device.name}` : ''}` : 'Belum tersambung', ready);
    const readyControls = [
      '#find-keys-button', '#find-phone-button', '#roll-dice-button', '#send-text-button',
      '#save-text-button', '#read-settings', '#save-settings', '#screen-start',
      '#screen-capture', '#screen-save', '#screen-stop', '#refresh-text-slots', '#refresh-image-slots',
      '#send-image-button', '#save-image-button', '#send-manual-notif', '#clear-manual-notif',
      '#send-manual-nav', '#stop-manual-nav', '#open-module-button',
    ];
    for (const selector of readyControls) {
      const element = $(selector);
      if (element) element.disabled = !ready;
    }
    $('#find-keys-button').disabled = !ready || !capAvailable(CAP.buzzer);
    $('#send-image-button').disabled = !ready || !activeImage || !capAvailable(CAP.bitmap);
    $('#save-image-button').disabled = !ready || !activeImage || !capAvailable(CAP.bitmap);
    $('#install-firmware').disabled = !ready || !firmware || !capAvailable(CAP.ota);
    for (const button of $$('.remote')) button.disabled = !ready;
    if (ready && info) renderDevice();
    if (!ready) {
      for (const item of pendingAcks.values()) item.reject(new Error('Koneksi terputus.'));
      pendingAcks.clear();
      currentFindKeys = false;
      currentFindPhone = false;
      screenActive = false;
      clearInterval(screenKeepAlive);
      screenKeepAlive = null;
      $('#screen-status').textContent = 'Koneksi terputus.';
      $('#find-keys-button').textContent = 'Cari kunci';
      $('#find-phone-status').textContent = '';
      $('#find-phone-button').textContent = 'Aktifkan notifikasi web';
      for (const button of $$('.expression')) button.disabled = true;
      if (info) ui.summary.textContent = `Lokana OS ${info.version} · terakhir tersambung`;
    }
  }

  function onDisconnected() {
    connectionGeneration++;
    rx = null;
    tx = null;
    receiveBuffer = [];
    setReady(false);
    log('Koneksi BLE terputus.');
    toast('Koneksi Lokana terputus.');
  }

  function parseTextSlot(payload) {
    if (payload.length < 6 || payload[0] !== 1) return null;
    const slot = payload[1];
    return { slot, style: payload[2], size: payload[3], font: payload[4],
      text: decoder.decode(payload.subarray(6, Math.min(6 + payload[5], payload.length))) };
  }

  function handleFrame(frame) {
    const type = frame[0];
    const frameSeq = frame[1];
    const payload = frame.subarray(4);
    window.dispatchEvent(new CustomEvent('lokana-frame', { detail: { type, payload } }));
    if (type === TYPE.ack) {
      handleAck(frameSeq, payload);
      return;
    }
    if (type === TYPE.deviceInfo) {
      try {
        info = parseDeviceInfo(payload);
        renderDevice();
        log(`DEVICE_INFO: ${info.name || 'Lokana'} · ${info.version} · ${info.width}×${info.height}.`);
      } catch (error) { log(`DEVICE_INFO gagal dibaca: ${error.message}`); }
      return;
    }
    if (type === TYPE.settings) {
      try { parseSettings(payload); } catch (error) { log(error.message); }
      return;
    }
    if (type === TYPE.dice && payload.length >= 3 && payload[0] === 1) {
      const values = [...payload.subarray(3, 3 + payload[2])];
      $('#dice-result').textContent = payload[1] === 7
        ? (values[0] === 0 ? 'Angka' : 'Gambar')
        : values.length === 2 ? `${values[0]} + ${values[1]} = ${values[0] + values[1]}` : values.join(', ');
      log(`Hasil dadu diterima: ${$('#dice-result').textContent}.`);
      return;
    }
    if (type === TYPE.findKeys && payload.length) {
      currentFindKeys = payload[0] !== 0;
      $('#find-keys-button').textContent = currentFindKeys ? 'Hentikan bunyi' : 'Cari kunci';
      log(currentFindKeys ? 'Buzzer Lokana aktif.' : 'Buzzer Lokana berhenti.');
      return;
    }
    if (type === TYPE.findPhone && payload.length) {
      currentFindPhone = payload[0] !== 0;
      $('#find-phone-status').textContent = currentFindPhone ? 'Lokana sedang memanggil browser ini.' : 'Panggilan berhenti.';
      $('#find-phone-button').textContent = currentFindPhone ? 'Hentikan panggilan' : 'Aktifkan notifikasi web';
      if (currentFindPhone && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification('Lokana memanggil', { body: 'Buka halaman Lokana Web untuk menghentikan panggilan.' });
        } catch (error) {
          log(`Notifikasi browser tidak bisa ditampilkan: ${error.message}`);
        }
      }
      return;
    }
    if (type === TYPE.textSlot) {
      const item = parseTextSlot(payload);
      if (item) {
        textSlots.set(item.slot, item);
        renderTextSlots();
      }
      return;
    }
    if (type === TYPE.anim && payload[0] === 6) {
      imageSlotInfo = [];
      for (let offset = 1, slot = 1; slot <= 8 && offset + 2 < payload.length; offset += 3, slot++) {
        imageSlotInfo.push({ slot, frames: payload[offset], width: payload[offset + 1], height: payload[offset + 2] });
      }
      renderImageSlots();
      return;
    }
    if (type === TYPE.screen && payload.length >= 4 && payload[0] === 2) {
      renderScreen(payload);
      return;
    }
    if (type === TYPE.ota && payload.length >= 2 && payload[0] === 4) {
      const received = payload.length >= 5 ? readU32(payload, 1) : 0;
      const percentage = firmware ? Math.min(100, Math.round(received / firmware.bytes.length * 100)) : null;
      $('#firmware-status').textContent = percentage === null
        ? `Lokana menerima ${(received / 1024).toFixed(0)} KB firmware.`
        : `Lokana menerima ${percentage}% firmware.`;
      return;
    }
    if (type === TYPE.ota && payload.length >= 2 && payload[0] === 3) {
      $('#firmware-status').textContent = `Pembaruan dihentikan oleh Lokana (kode ${payload[1]}).`;
      log(`OTA ABORT dari device, alasan ${payload[1]}.`);
      return;
    }
    log(`Pesan Lokana: type 0x${type.toString(16)}, seq ${frameSeq}, ${payload.length} byte.`);
  }

  function onNotification(event) {
    const view = event.target.value;
    receiveBuffer.push(...new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    while (receiveBuffer.length >= 4) {
      const length = receiveBuffer[2] | (receiveBuffer[3] << 8);
      if (length > MAX_PAYLOAD) {
        receiveBuffer = [];
        log(`Frame masuk terlalu besar (${length} byte); buffer direset.`);
        return;
      }
      const total = length + 4;
      if (receiveBuffer.length < total) return;
      const frame = Uint8Array.from(receiveBuffer.splice(0, total));
      handleFrame(frame);
    }
  }

  async function connect() {
    if (!hasWebBluetooth()) {
      toast(isAppleMobile()
        ? 'Buka halaman ini di Bluefy untuk menggunakan Bluetooth di iPhone.'
        : 'Web Bluetooth tidak tersedia di browser ini.');
      return;
    }
    ui.connect.disabled = true;
    setStatus('Pilih Lokana dari daftar…', false, true);
    try {
      device = await navigator.bluetooth.requestDevice({
        filters: [{ services: [UUID.service] }],
        optionalServices: [UUID.service],
      });
      info = null;
      settings = null;
      ui.title.textContent = device.name || 'Lokana';
      ui.summary.textContent = 'Menyambung dan membaca kemampuan perangkat…';
      ui.meta.textContent = 'Membangun sesi Lokana Link';
      device.addEventListener('gattserverdisconnected', onDisconnected);
      setStatus(`Menyambung ke ${device.name || 'Lokana'}…`, false, true);
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(UUID.service);
      rx = await service.getCharacteristic(UUID.rx);
      tx = await service.getCharacteristic(UUID.tx);
      tx.addEventListener('characteristicvaluechanged', onNotification);
      await tx.startNotifications();
      connectionGeneration++;
      receiveBuffer = [];
      log(`BLE tersambung ke ${device.name || 'Lokana'}; notifikasi TX aktif.`);

      const helloName = encoder.encode(`Lokana Web ${isAppleMobile() ? 'iOS' : 'BLE'}`);
      const hello = makeWriter().u8(1).u8(4).u8(helloName.length).raw(helloName).done();
      const helloStatus = await send(TYPE.hello, hello);
      if (helloStatus !== 0) throw new Error(`HELLO ditolak: ${statusName(helloStatus)}.`);
      log('HELLO diterima. Sesi Lokana Link siap.');
      setReady(true);
      setStatus(`Tersambung · ${device.name || 'Lokana'}`, true);
      await send(TYPE.timeSync, makeWriter().u32(Math.floor(Date.now() / 1000))
        .i16(-new Date().getTimezoneOffset()).done(), { ack: false });
      await send(TYPE.settings, Uint8Array.of(0));
      toast('Lokana tersambung dan siap dikontrol.');
    } catch (error) {
      if (device?.gatt?.connected) device.gatt.disconnect();
      else {
        rx = null;
        tx = null;
        setReady(false);
      }
      const message = connectionErrorMessage(error);
      setStatus(message);
      log(`Koneksi gagal: ${error.name || 'Error'}: ${error.message}`);
      toast(message);
    }
  }

  function capAvailable(cap) {
    return !!info && (info.caps & cap) !== 0;
  }

  async function sendChecked(type, payload, label) {
    try {
      const status = await send(type, payload);
      if (status !== 0) throw new Error(statusName(status));
      log(`${label}: OK.`);
      toast(`${label} berhasil.`);
      return true;
    } catch (error) {
      log(`${label} gagal: ${error.message}`);
      toast(`${label} gagal: ${error.message}`);
      return false;
    }
  }

  function renderTextSlots() {
    const root = $('#text-slots');
    if (!textSlots.size) {
      root.innerHTML = '<p class="muted">Slot kosong atau belum ada balasan.</p>';
      return;
    }
    root.replaceChildren();
    for (let slot = 1; slot <= 8; slot++) {
      const item = textSlots.get(slot) || { text: '' };
      const row = document.createElement('div');
      row.className = 'slot-row';
      const copy = document.createElement('span');
      copy.className = 'slot-copy';
      const label = document.createElement('strong');
      label.textContent = `#${slot}`;
      copy.append(label, document.createTextNode(item.text || '(kosong)'));
      row.append(copy);
      const show = document.createElement('button');
      show.className = 'button button-secondary';
      show.textContent = 'Tampilkan';
      show.disabled = !item.text;
      show.addEventListener('click', () => sendChecked(TYPE.textSlot,
        makeWriter().u8(2).u8(slot).u16(0).done(), `Tampilkan slot ${slot}`));
      const remove = document.createElement('button');
      remove.className = 'button button-quiet';
      remove.textContent = 'Hapus';
      remove.disabled = !item.text;
      remove.addEventListener('click', async () => {
          const payload = makeWriter().u8(0).u8(0).u16(0).u8(slot).str('').u8(0).done();
        if (await sendChecked(TYPE.customText, payload, `Hapus slot ${slot}`)) {
          textSlots.set(slot, { text: '' });
          renderTextSlots();
        }
      });
      row.append(show, remove);
      root.append(row);
    }
  }

  function renderImageSlots() {
    const root = $('#image-slots');
    root.replaceChildren();
    if (!imageSlotInfo.length) {
      root.textContent = 'Belum ada data galeri dari Lokana.';
      return;
    }
    for (const item of imageSlotInfo) {
      const box = document.createElement('div');
      box.className = 'image-slot';
      const canvas = document.createElement('canvas');
      canvas.width = 128;
      canvas.height = 64;
      const context = canvas.getContext('2d');
      context.fillStyle = '#000';
      context.fillRect(0, 0, 128, 64);
      const title = document.createElement('span');
      title.textContent = `Slot ${item.slot} · ${item.frames ? `${item.width}×${item.height}` : 'kosong'}`;
      const actions = document.createElement('div');
      actions.className = 'button-row';
      const show = document.createElement('button');
      show.className = 'button button-secondary';
      show.textContent = 'Tampil';
      show.disabled = !item.frames;
      show.addEventListener('click', () => sendChecked(TYPE.anim,
        Uint8Array.of(8, item.slot, 0, 0), `Tampilkan gambar ${item.slot}`));
      const remove = document.createElement('button');
      remove.className = 'button button-quiet';
      remove.textContent = 'Hapus';
      remove.addEventListener('click', async () => {
        if (await sendChecked(TYPE.anim, Uint8Array.of(7, item.slot), `Hapus gambar ${item.slot}`)) {
          item.frames = 0;
          renderImageSlots();
        }
      });
      actions.append(show, remove);
      box.append(canvas, title, actions);
      root.append(box);
      if (item.frames) {
        const context = canvas.getContext('2d');
        context.fillStyle = '#17141a';
        context.font = '12px system-ui';
        context.fillText(`${item.frames} bingkai`, 8, 34);
      }
    }
  }

  async function loadTextSlots() {
    if (!capAvailable(CAP.textSlot)) return toast('Firmware ini belum mendukung slot teks.');
    textSlots.clear();
    $('#text-slots').textContent = 'Membaca slot teks…';
    let timer;
    const listener = (event) => {
      if (event.detail.type === TYPE.textSlot && event.detail.payload[0] === 1) {
        const item = parseTextSlot(event.detail.payload);
        if (item) textSlots.set(item.slot, item);
        if (textSlots.size >= 8) finish();
      }
    };
    let finish;
    let completed = false;
    const received = new Promise((resolve) => {
      finish = () => {
        if (completed) return;
        completed = true;
        clearTimeout(timer);
        window.removeEventListener('lokana-frame', listener);
        resolve();
      };
      timer = setTimeout(finish, 1800);
      window.addEventListener('lokana-frame', listener);
    });
    try {
      const status = await send(TYPE.textSlot, Uint8Array.of(0));
      if (status !== 0) throw new Error(statusName(status));
      await received;
      renderTextSlots();
    } catch (error) {
      finish();
      $('#text-slots').textContent = `Gagal membaca: ${error.message}`;
    }
  }

  function makeBitmapPayload(operation, slot, duration, x, y, bitmap) {
    const writer = makeWriter().u8(operation).u8(slot).u16(duration).i16(x).i16(y)
      .u8(bitmap.width).u8(bitmap.height);
    writer.raw(bitmap.data);
    return writer.done();
  }

  function currentBitmap() {
    return activeImage ? { width: 128, height: 64, data: activeImage.data } : null;
  }

  async function loadImage(file) {
    if (!file) {
      activeImage = null;
      $('#send-image-button').disabled = true;
      $('#save-image-button').disabled = true;
      return;
    }
    activeImage = null;
    $('#send-image-button').disabled = true;
    $('#save-image-button').disabled = true;
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('Berkas gambar tidak bisa dibuka.'));
        image.src = objectUrl;
      });
      const canvas = $('#image-preview');
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.fillStyle = '#000';
      context.fillRect(0, 0, 128, 64);
      const scale = Math.min(128 / image.naturalWidth, 64 / image.naturalHeight);
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const x = Math.floor((128 - width) / 2);
      const y = Math.floor((64 - height) / 2);
      context.drawImage(image, x, y, width, height);
      const pixels = context.getImageData(0, 0, 128, 64).data;
      const bytes = new Uint8Array(1024);
      const threshold = Number($('#image-threshold').value);
      for (let py = 0; py < 64; py++) {
        for (let px = 0; px < 128; px++) {
          const i = (py * 128 + px) * 4;
          const luminance = (pixels[i] * 299 + pixels[i + 1] * 587 + pixels[i + 2] * 114) / 1000;
          if (pixels[i + 3] >= 128 && luminance >= threshold) bytes[py * 16 + (px >> 3)] |= 0x80 >> (px & 7);
        }
      }
      activeImage = { data: bytes, width, height };
      $('#image-details').textContent = `${file.name} · ${image.naturalWidth}×${image.naturalHeight} → ${width}×${height} px`;
      $('#send-image-button').disabled = !rx || !capAvailable(CAP.bitmap);
      $('#save-image-button').disabled = !rx || !capAvailable(CAP.bitmap);
    } catch (error) {
      toast(error.message);
      log(`Gambar gagal diproses: ${error.message}`);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  function drawBitmap(canvas, width, height, bytes, offset = 0) {
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const on = (bytes[offset + y * Math.ceil(width / 8) + (x >> 3)] & (0x80 >> (x & 7))) !== 0;
        const i = (y * width + x) * 4;
        image.data[i] = on ? 244 : 0;
        image.data[i + 1] = on ? 120 : 0;
        image.data[i + 2] = on ? 170 : 0;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }

  function renderScreen(payload) {
    const width = payload[2], height = payload[3];
    if (!width || !height || width > 128 || height > 64) return;
    const canvas = $('#screen-canvas');
    canvas.width = width;
    canvas.height = height;
    const frameBytes = Math.ceil(width / 8) * height;
    if (payload.length < 4 + frameBytes) return;
    drawBitmap(canvas, width, height, payload, 4);
    screenFrameAvailable = true;
    $('#screen-save').disabled = !rx;
    $('#screen-status').textContent = payload[1] & 1 ? `Layar menyala · ${width}×${height}` : 'Layar Lokana mati';
  }

  function saveScreenPng() {
    const canvas = $('#screen-canvas');
    canvas.toBlob((blob) => {
      if (!blob) return toast('Gagal membuat PNG.');
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `lokana-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  }

  async function startScreen() {
    if (!capAvailable(CAP.screen)) return toast('Firmware ini belum mendukung mirror layar.');
    try {
      await send(TYPE.screen, Uint8Array.of(0, 10), { ack: false });
      screenActive = true;
      $('#screen-status').textContent = 'Menunggu frame dari Lokana…';
      clearInterval(screenKeepAlive);
      screenKeepAlive = setInterval(() => {
        if (rx && screenActive) send(TYPE.screen, Uint8Array.of(0, 10), { ack: false })
          .catch((error) => log(`Keepalive mirror gagal: ${error.message}`));
      }, 10000);
      log('Mirror layar dimulai.');
    } catch (error) { toast(`Mirror gagal: ${error.message}`); }
  }

  async function stopScreen() {
    screenActive = false;
    clearInterval(screenKeepAlive);
    screenKeepAlive = null;
    if (rx) {
      try { await send(TYPE.screen, Uint8Array.of(1), { ack: false }); }
      catch (error) { log(`Stop mirror gagal: ${error.message}`); }
    }
    $('#screen-status').textContent = 'Mirror dihentikan.';
  }

  async function saveSettings() {
    if (!settings) return toast('Baca pengaturan dulu sebelum menyimpan.');
    const writer = makeWriter().u8(1);
    const item = (key, data) => writer.u8(key).u8(data.length).raw(data);
    item(1, [Number($('#setting-brightness').value)]);
    item(2, [$('#setting-sound').checked ? 1 : 0]);
    item(3, [Number($('#setting-timeout').value) & 0xff, Number($('#setting-timeout').value) >> 8]);
    item(4, [$('#setting-flip').checked ? 1 : 0]);
    const nameBytes = [];
    for (const char of $('#setting-name').value.trim()) {
      const bytes = encoder.encode(char);
      if (nameBytes.length + bytes.length > 26) break;
      nameBytes.push(...bytes);
    }
    const name = Uint8Array.from(nameBytes);
    item(5, [...name]);
    item(6, [1]);
    if (settings.notifPopup !== undefined) item(7, [Math.max(0, Math.min(60, Number($('#setting-notif-popup').value) || 0))]);
    if (settings.bootGuide !== undefined) item(8, [$('#setting-guide').checked ? 1 : 0]);
    if (settings.leaveAlert !== undefined) item(9, [$('#setting-leave').checked ? 1 : 0]);
    if (settings.clockStyle !== undefined) item(10, [Number($('#setting-clock').value)]);
    const ok = await sendChecked(TYPE.settings, writer.done(), 'Simpan pengaturan');
    if (ok) {
      settings = null;
      setTimeout(() => send(TYPE.settings, Uint8Array.of(0)).catch((error) => log(error.message)), 250);
    }
  }

  function renderExpressions() {
    const labels = ['Netral', 'Senang', 'Sedih', 'Marah', 'Ngantuk', 'Kaget', 'Cinta', 'Pusing',
      'Curiga', 'Bosan', 'Semangat', 'Gugup', 'Kedip'];
    const icons = ['😐', '😊', '😢', '😠', '😴', '😮', '😍', '😵', '🤨', '😒', '🤩', '😬', '😉'];
    const root = $('#expressions');
    labels.forEach((label, id) => {
      const button = document.createElement('button');
      button.className = 'expression';
      button.disabled = true;
      button.innerHTML = `<span>${icons[id]}</span><small>${label}</small>`;
      button.addEventListener('click', () => sendChecked(TYPE.expression,
        makeWriter().u8(id).u16(Number($('#expression-hold').value)).done(), `Ekspresi ${label.toLowerCase()}`));
      root.append(button);
    });
  }

  async function showText(slot) {
    const text = decodeAsciiForOled($('#text-content').value);
    if (!text.trim()) return toast('Teks masih kosong.');
    const writer = makeWriter().u8(Number($('#text-style').value)).u8(Number($('#text-size').value))
      .u16(Number($('#text-duration').value)).u8(slot).str(text, 200).u8(Number($('#text-font').value));
    return sendChecked(TYPE.customText, writer.done(), slot ? `Simpan teks ke slot ${slot}` : 'Tampilkan teks');
  }

  async function sendManualNotification(remove = false) {
    const id = manualNotifId || (manualNotifId = Math.floor(Date.now() % 0xffffffff));
    const writer = makeWriter().u8(remove ? 1 : 0).u32(id);
    if (!remove) writer.u8(1).u8(0).str($('#manual-notif-app').value || 'Web', 24)
      .str(decodeAsciiForOled($('#manual-notif-title').value), 48)
      .str(decodeAsciiForOled($('#manual-notif-body').value), 160);
    const ok = await sendChecked(TYPE.notif, writer.done(), remove ? 'Hapus notifikasi' : 'Kirim notifikasi manual');
    if (remove && ok) manualNotifId = 0;
  }

  async function sendNavigation(stop = false) {
    if (stop) return sendChecked(TYPE.nav, Uint8Array.of(1), 'Hentikan navigasi');
    const distance = Math.max(0, Number($('#nav-distance').value) || 0);
    const writer = makeWriter().u8(0).u32(distance).str(`${distance} m`, 15)
      .str(decodeAsciiForOled($('#nav-instruction').value), 63)
      .str(decodeAsciiForOled($('#nav-street').value), 63)
      .u16(0xffff).u8(0).u8(0).str(decodeAsciiForOled($('#nav-eta').value), 15);
    return sendChecked(TYPE.nav, writer.done(), 'Kirim navigasi manual');
  }

  function readFirmwareVersion(bytes) {
    if (!bytes.length || bytes[0] !== 0xe9) return null;
    const text = decoder.decode(bytes);
    const match = text.match(/LOKANA_OS_VERSION:([0-9A-Za-z.+_-]{1,31})/);
    return match ? match[1] : null;
  }

  async function inspectFirmware(file) {
    firmware = null;
    $('#install-firmware').disabled = true;
    if (!file) return;
    try {
      if (file.size < 1024 || file.size > 1.75 * 1024 * 1024) throw new Error('Berkas harus berukuran 1 KB hingga 1,75 MB (batas slot OTA Lokana).');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const version = readFirmwareVersion(bytes);
      if (!version) throw new Error('Bukan image ESP32 Lokana yang dikenali (versi Lokana tidak ditemukan).');
      firmware = { bytes, version, name: file.name };
      $('#firmware-info').textContent = `${file.name} · v${version} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
      $('#install-firmware').disabled = !rx || !capAvailable(CAP.ota);
    } catch (error) {
      $('#firmware-info').textContent = error.message;
      toast(error.message);
    }
  }

  async function installFirmware() {
    if (!firmware || !capAvailable(CAP.ota)) return;
    if (!window.crypto?.subtle) return toast('SHA-256 perlu browser modern melalui HTTPS.');
    if (!window.confirm(`Pasang Lokana OS ${firmware.version} dari ${firmware.name}?\n\nJangan putuskan daya atau menutup halaman.`)) return;
    const button = $('#install-firmware');
    const progress = $('#firmware-progress');
    button.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    $('#firmware-status').textContent = 'Menghitung SHA-256…';
    let otaStarted = false;
    try {
      if (navigator.wakeLock?.request) {
        try { otaWakeLock = await navigator.wakeLock.request('screen'); }
        catch (error) { log(`Tidak bisa menahan layar tetap aktif: ${error.message}`); }
      }
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', firmware.bytes));
      const begin = makeWriter().u8(0).u32(firmware.bytes.length).raw(digest).str(firmware.version, 31).done();
      let status = await send(TYPE.ota, begin);
      if (status !== 0) throw new Error(`OTA BEGIN: ${statusName(status)}`);
      otaStarted = true;
      for (let offset = 0; offset < firmware.bytes.length; offset += 1195) {
        const chunk = firmware.bytes.subarray(offset, Math.min(offset + 1195, firmware.bytes.length));
        status = await send(TYPE.ota, makeWriter().u8(1).u32(offset).raw(chunk).done());
        if (status !== 0) {
          await send(TYPE.ota, Uint8Array.of(3, 5), { ack: false }).catch(() => {});
          throw new Error(`OTA CHUNK ${offset}: ${statusName(status)}`);
        }
        progress.value = Math.min(0.99, (offset + chunk.length) / firmware.bytes.length);
        $('#firmware-status').textContent = `Mengirim ${Math.round(progress.value * 100)}%… jangan tutup halaman.`;
      }
      $('#firmware-status').textContent = 'Memasang dan menunggu restart Lokana…';
      status = await send(TYPE.ota, Uint8Array.of(2));
      if (status !== 0) throw new Error(`OTA END: ${statusName(status)}`);
      progress.value = 1;
      $('#firmware-status').textContent = 'Firmware terkirim. Lokana sedang restart; tunggu tersambung kembali.';
      log(`OTA v${firmware.version} selesai dikirim.`);
    } catch (error) {
      if (otaStarted && rx) {
        await send(TYPE.ota, Uint8Array.of(3, 5), { ack: false }).catch(() => {});
      }
      $('#firmware-status').textContent = `Pembaruan gagal: ${error.message}`;
      log(`OTA gagal: ${error.message}`);
      toast(`Pembaruan gagal: ${error.message}`);
    } finally {
      if (otaWakeLock) {
        await otaWakeLock.release().catch(() => {});
        otaWakeLock = null;
      }
      button.disabled = !rx || !capAvailable(CAP.ota);
    }
  }

  function activateTab(tab) {
    $$('.tab').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
    $$('.pane').forEach((pane) => pane.classList.toggle('active', pane.id === `pane-${tab}`));
    if (tab !== 'screen' && screenActive) stopScreen();
  }

  function wireEvents() {
    ui.connect.addEventListener('click', connect);
    ui.disconnect.addEventListener('click', () => {
      if (device?.gatt?.connected) device.gatt.disconnect();
    });
    $('#clear-log').addEventListener('click', () => { ui.log.textContent = ''; });
    $$('.tab, .text-button').forEach((button) => button.addEventListener('click', () => activateTab(button.dataset.tab)));
    renderExpressions();

    $('#find-keys-button').addEventListener('click', () => {
      const on = !currentFindKeys;
      sendChecked(TYPE.findKeys, Uint8Array.of(on ? 1 : 0, Number($('#find-keys-duration').value)),
        on ? 'Mulai Cari kunci' : 'Hentikan Cari kunci');
    });
    $('#find-phone-button').addEventListener('click', async () => {
      if (currentFindPhone) {
        await sendChecked(TYPE.findPhone, Uint8Array.of(0), 'Hentikan Cari HP');
        return;
      }
      if (!('Notification' in window)) {
        $('#find-phone-status').textContent = 'Browser ini tidak mendukung Web Notification. Coba triple-tap menu di Lokana untuk menguji.';
        return;
      }
      try {
        const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
        $('#find-phone-status').textContent = permission === 'granted'
          ? 'Izin aktif. Triple-tap menu di Lokana lalu pilih Cari HP untuk menguji.'
          : 'Izin notifikasi ditolak browser. Cari HP tetap hanya aktif selama halaman terbuka.';
      } catch (error) {
        $('#find-phone-status').textContent = `Browser menolak izin notifikasi: ${error.message}`;
      }
    });
    $('#roll-dice-button').addEventListener('click', () => sendChecked(TYPE.dice,
      Uint8Array.of(0, Number($('#dice-type').value)), 'Lempar dadu'));
    $('#open-module-button').addEventListener('click', () => sendChecked(TYPE.goto,
      makeWriter().str($('#module-name').value).done(), `Buka modul ${$('#module-name').value}`));
    $$('.remote').forEach((button) => button.addEventListener('click', () =>
      send(TYPE.screen, Uint8Array.of(3, Number(button.dataset.gesture)), { ack: false })
        .then(() => log(`Remote gestur ${button.dataset.gesture} dikirim.`))
        .catch((error) => toast(error.message))));

    $('#send-text-button').addEventListener('click', () => showText(0));
    $('#save-text-button').addEventListener('click', () => showText(Number($('#text-slot').value)));
    $('#refresh-text-slots').addEventListener('click', loadTextSlots);
    $('#image-file').addEventListener('change', (event) => loadImage(event.target.files[0]));
    $('#image-threshold').addEventListener('input', () => {
      const file = $('#image-file').files[0];
      if (file) loadImage(file);
    });
    $('#send-image-button').addEventListener('click', () => {
      const bitmap = currentBitmap();
      if (!bitmap) return;
      sendChecked(TYPE.bitmap, makeBitmapPayload(0, 0, Number($('#image-duration').value),
        Number($('#image-x').value) || 0, Number($('#image-y').value) || 0, bitmap), 'Tampilkan gambar');
    });
    $('#save-image-button').addEventListener('click', () => {
      const bitmap = currentBitmap();
      if (!bitmap) return;
      sendChecked(TYPE.bitmap, makeBitmapPayload(1, Number($('#image-slot').value), 0, 0, 0, bitmap),
        `Simpan gambar ke slot ${$('#image-slot').value}`);
    });
    $('#refresh-image-slots').addEventListener('click', async () => {
      if (!capAvailable(CAP.anim)) return toast('Firmware ini belum mendukung galeri gambar.');
      $('#image-slots').textContent = 'Membaca galeri…';
      try {
        const status = await send(TYPE.anim, Uint8Array.of(5));
        if (status !== 0) throw new Error(statusName(status));
      } catch (error) { $('#image-slots').textContent = `Gagal membaca galeri: ${error.message}`; }
    });

    $('#screen-start').addEventListener('click', startScreen);
    $('#screen-capture').addEventListener('click', () => send(TYPE.screen, Uint8Array.of(4), { ack: false })
      .catch((error) => toast(error.message)));
    $('#screen-save').addEventListener('click', saveScreenPng);
    $('#screen-stop').addEventListener('click', stopScreen);

    $('#read-settings').addEventListener('click', async () => {
      try {
        const status = await send(TYPE.settings, Uint8Array.of(0));
        if (status !== 0) toast(`Baca pengaturan gagal: ${statusName(status)}`);
        else toast('Permintaan pengaturan dikirim.');
      } catch (error) { toast(error.message); }
    });
    $('#save-settings').addEventListener('click', saveSettings);
    $('#send-manual-notif').addEventListener('click', () => sendManualNotification(false));
    $('#clear-manual-notif').addEventListener('click', () => sendManualNotification(true));
    $('#send-manual-nav').addEventListener('click', () => sendNavigation(false));
    $('#stop-manual-nav').addEventListener('click', () => sendNavigation(true));
    $('#firmware-file').addEventListener('change', (event) => inspectFirmware(event.target.files[0]));
    $('#install-firmware').addEventListener('click', installFirmware);
    window.addEventListener('beforeunload', () => {
      if (screenActive && rx) send(TYPE.screen, Uint8Array.of(1), { ack: false }).catch(() => {});
      if (device?.gatt?.connected) device.gatt.disconnect();
    });
  }

  if (!window.isSecureContext) {
    setStatus('Halaman membutuhkan HTTPS atau localhost.');
    ui.connect.disabled = true;
  } else if (!hasWebBluetooth()) {
    setStatus('Web Bluetooth tidak tersedia. Android: Chrome · iPhone: Bluefy');
    ui.connect.disabled = true;
    log('Browser ini tidak mengekspos Web Bluetooth API.');
  } else {
    setStatus('Siap · Lokana belum tersambung');
  }

  if (ui.iosHelp) ui.iosHelp.hidden = !isAppleMobile();
  wireEvents();
})();
