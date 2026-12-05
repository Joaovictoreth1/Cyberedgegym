'use strict';

const form = document.querySelector('#edge-form');
const notice = document.querySelector('#lead-notice');
const submitButton = form.querySelector('button[type="submit"]');
const fields = form.querySelectorAll('input, select');
const config = document.querySelector('meta[name="cyberedge-api"]');
const endpoint = config.content ? new URL(config.content + '/api/contato') : null;
const canSubmit = endpoint && typeof globalThis.crypto?.randomUUID === 'function';
let submitting = false;
let lastRequest = null;

function showNotice(state, message) {
    notice.dataset.state = state;
    notice.textContent = message;
}

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || !canSubmit) return;

    const values = new FormData(form);
    const body = JSON.stringify(Object.fromEntries(
        ['nome', 'academia', 'whatsapp', 'tier'].map(key => [key, values.get(key).trim()]),
    ));
    if (lastRequest?.body !== body) {
        lastRequest = { body, key: crypto.randomUUID() };
    }

    submitting = true;
    submitButton.disabled = true;
    fields.forEach(field => { field.disabled = true; });
    form.setAttribute('aria-busy', 'true');
    showNotice('pending', 'Enviando solicitação…');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Idempotency-Key': lastRequest.key },
            body,
            credentials: 'omit',
            signal: controller.signal,
        });
        if (response.status === 201) {
            form.reset();
            lastRequest = null;
            showNotice('success', 'Solicitação recebida. Nossa equipe entrará em contato.');
        } else if (response.status === 422) {
            showNotice('error', 'Confira o nome, a academia, o WhatsApp com DDD e o plano.');
        } else if (response.status === 429) {
            const retryAfter = response.headers.get('Retry-After');
            const wait = retryAfter && /^[1-9][0-9]{0,3}$/.test(retryAfter)
                ? `Aguarde ${retryAfter} ${retryAfter === '1' ? 'segundo' : 'segundos'}`
                : 'Aguarde um pouco';
            showNotice('error', `Muitas tentativas. ${wait} e tente novamente.`);
        } else {
            showNotice('error', 'Não foi possível confirmar o envio. Tente novamente.');
        }
    } catch {
        showNotice('error', 'Não foi possível confirmar o envio. Tente novamente.');
    } finally {
        clearTimeout(timeout);
        submitting = false;
        form.removeAttribute('aria-busy');
        fields.forEach(field => { field.disabled = false; });
        submitButton.disabled = false;
    }
});

if (canSubmit) {
    submitButton.disabled = false;
} else {
    showNotice('error', 'Formulário indisponível. Use o link de e-mail abaixo.');
}
