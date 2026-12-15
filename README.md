# Voltaşehir · EE303 Şebeke & Darboğaz Oyunu

Sınıf için çok oyunculu ekonomik dağıtım (DC-OPF, LMP), Newton-Raphson AC güç akışı ve darboğaz (kısıt teorisi) oyunu.

- Sunucu ekranı (projeksiyon): `?host`
- Solo prova (botlarla, internetsiz): `?solo`
- Oyuncular: QR kod ya da oda kodu ile katılır (`?r=KOD`)

Gerçek zamanlı bağlantı hesap gerektirmeyen genel MQTT sunucuları üzerinden çalışır (EMQX, HiveMQ, Mosquitto). Kütüphaneler `vendor/` içinde: three.js 0.170, mqtt.js 5.17, qrcode-generator 1.4.4.
