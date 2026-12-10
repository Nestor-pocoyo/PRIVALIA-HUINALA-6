'use strict';
const button = document.getElementById('test-button');
const result = document.getElementById('test-result');
button.addEventListener('click', () => {
  result.textContent = 'Interacción local correcta. Sin conexión a datos reales.';
});
