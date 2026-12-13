// Réglages WebRTC communs (1.6.77) : serveurs STUN publics pour trouver l'adresse de chaque ordinateur.
// L'image passe en direct d'un ordinateur à l'autre ; aucun serveur relais (TURN) : un réseau très fermé peut bloquer.
window.POV_RTC = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
