// Gerçek zamanlı bağlantı: ücretsiz, hesap gerektirmeyen genel MQTT sunucuları (WebSocket/TLS)
export const BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
export const PREFIX = 'ee303grid/v1/';

export function connect(brokerIdx, { onStatus, onMessage, subs = [] }) {
  const url = BROKERS[brokerIdx];
  const client = window.mqtt.connect(url, {
    clientId: 'g' + Math.random().toString(36).slice(2, 12),
    keepalive: 20, reconnectPeriod: 2000, connectTimeout: 8000, clean: true,
  });
  client.on('connect', () => {
    onStatus?.('ok');
    subs.forEach(t => client.subscribe(PREFIX + t, { qos: 1 }));
  });
  client.on('reconnect', () => onStatus?.('reconnect'));
  client.on('offline', () => onStatus?.('offline'));
  client.on('error', () => onStatus?.('error'));
  client.on('message', (topic, buf) => {
    let data; try { data = JSON.parse(new TextDecoder().decode(buf)); } catch { return; }
    if (!data || typeof data !== 'object') return;
    onMessage?.(topic.slice(PREFIX.length), data);
  });
  return {
    client,
    pub(topic, data, retain = false) {
      if (!client.connected) return false;
      client.publish(PREFIX + topic, JSON.stringify(data), { qos: 1, retain });
      return true;
    },
    sub(topic) { client.subscribe(PREFIX + topic, { qos: 1 }); },
    connected: () => client.connected,
    end() { try { client.end(true); } catch {} },
  };
}

// Oda kodu verilen ama sunucusu bilinmeyen oyuncu için: sunucuları sırayla dene
export function probeRoom(code, timeout = 3500) {
  return new Promise(resolve => {
    let i = 0;
    const next = () => {
      if (i >= BROKERS.length) return resolve(-1);
      const idx = i++;
      let done = false;
      const c = connect(idx, {
        subs: [code + '/st'],
        onMessage: (t, d) => { if (!done && d.room === code) { done = true; c.end(); resolve(idx); } },
      });
      setTimeout(() => { if (!done) { done = true; c.end(); next(); } }, timeout);
    };
    next();
  });
}
