import { expect, test } from '@playwright/test';

const data = {
    nome: 'Pessoa Teste',
    academia: 'Academia Teste',
    whatsapp: '11999998888',
    tier: 'pro',
};
const endpoint = 'http://localhost:8000/api/contato';

async function fill(page) {
    await page.getByLabel('Nome do gestor').fill(data.nome);
    await page.getByLabel('Nome da academia').fill(data.academia);
    await page.getByLabel('WhatsApp com DDD').fill(data.whatsapp);
    await page.getByLabel('Plano de interesse').selectOption(data.tier);
}

test.beforeEach(async ({ page }) => {
    await page.route(/^https:\/\/(cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//, route => route.abort());
    await page.goto('/#contact');
});

test('exposes one main heading and keeps the contact form in the main landmark', async ({ page }) => {
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(/THE EDGE\s*IS HERE\./);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(main.getByLabel('Nome do gestor')).toBeVisible();
});

test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('keeps submission disabled and offers an email link', async ({ page }) => {
        await expect(page.getByRole('button', { name: 'Enviar solicitação' })).toBeDisabled();
        await expect(page.getByRole('link', { name: 'contato@cyberedgegym.com.br' }))
            .toHaveAttribute('href', 'mailto:contato@cyberedgegym.com.br');
    });
});

test.describe('at 360 px with reduced motion and dark appearance', () => {
    test.use({ reducedMotion: 'reduce', colorScheme: 'dark', viewport: { width: 360, height: 900 } });

    test('keeps navigation and the form visible without motion or horizontal overflow', async ({ page }) => {
        await page.goto('/');
        const contact = page.getByRole('navigation').getByRole('link', { name: 'Contato' });
        await contact.focus();
        await expect(contact).toHaveCSS('outline-style', 'solid');
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/#contact$/);
        await expect(page.getByLabel('Nome do gestor')).toBeInViewport();
        await expect(page.locator('#edge-form')).toHaveCSS('animation-name', 'none');
        await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 20, 28)');
        expect(await page.locator('html').evaluate(element => element.scrollWidth)).toBe(360);
        await expect(page.locator('body')).not.toHaveClass(/custom-cursor/);
    });
});

test('submits once, only reports success on 201, and works without CDNs', async ({ page }) => {
    let calls = 0;
    let resolveRequest;
    const pending = new Promise(resolve => { resolveRequest = resolve; });
    await page.route(endpoint, async route => {
        calls++;
        expect(route.request().postDataJSON()).toEqual(data);
        expect(route.request().headers()['idempotency-key']).toMatch(/^[a-f0-9-]{36}$/);
        await pending;
        await route.fulfill({ status: 201, json: { id: 1 } });
    });
    await fill(page);
    const button = page.getByRole('button', { name: 'Enviar solicitação' });
    await button.click();
    await expect(button).toBeDisabled();
    await expect(page.getByRole('status')).toHaveText('Enviando solicitação…');
    await page.locator('#edge-form').dispatchEvent('submit');
    resolveRequest();
    await expect(page.getByRole('status')).toHaveText(/Solicitação recebida/);
    await expect(page.getByLabel('Nome do gestor')).toHaveValue('');
    expect(calls).toBe(1);
});

test('keeps inputs and reuses the retry key when delivery is unconfirmed', async ({ page }) => {
    const keys = [];
    await page.route(endpoint, async route => {
        keys.push(route.request().headers()['idempotency-key']);
        if (keys.length === 1) await route.abort();
        else await route.fulfill({ status: 201, json: { id: 2 } });
    });
    await fill(page);
    const button = page.getByRole('button', { name: 'Enviar solicitação' });
    await button.click();
    await expect(page.getByRole('status')).toHaveText(/Não foi possível confirmar/);
    await expect(page.getByLabel('WhatsApp com DDD')).toHaveValue(data.whatsapp);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
    await button.click();
    await expect(page.getByRole('status')).toHaveText(/Solicitação recebida/);
    expect(keys).toEqual([keys[0], keys[0]]);
});

test('does not report HTTP 200 as a created lead', async ({ page }) => {
    await page.route(endpoint, route => route.fulfill({ status: 200, json: {} }));
    await fill(page);
    await page.getByRole('button', { name: 'Enviar solicitação' }).click();
    await expect(page.getByRole('status')).toHaveText(/Não foi possível confirmar/);
    await expect(page.getByLabel('Nome do gestor')).toHaveValue(data.nome);
});

test('uses a new idempotency key when the visitor edits an unconfirmed submission', async ({ page }) => {
    const requests = [];
    await page.route(endpoint, async route => {
        const request = route.request();
        requests.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() });
        await route.fulfill({ status: requests.length === 1 ? 503 : 201, json: {} });
    });
    await fill(page);
    const button = page.getByRole('button', { name: 'Enviar solicitação' });
    await button.click();
    await expect(page.getByRole('status')).toHaveText(/Não foi possível confirmar/);
    await page.getByLabel('Nome da academia').fill('Outra Academia');
    await button.click();
    await expect(page.getByRole('status')).toHaveText(/Solicitação recebida/);
    expect(requests.map(request => request.body)).toEqual([data, { ...data, academia: 'Outra Academia' }]);
    expect(requests.map(request => request.key)).toEqual([expect.any(String), expect.any(String)]);
    expect(requests[0].key).not.toBe(requests[1].key);
});

test('shows the API retry interval without clearing the form', async ({ page }) => {
    await page.route(endpoint, route => route.fulfill({
        status: 429,
        headers: { 'Retry-After': '90', 'Access-Control-Expose-Headers': 'Retry-After' },
        json: {},
    }));
    await fill(page);
    const button = page.getByRole('button', { name: 'Enviar solicitação' });
    await button.click();
    await expect(page.getByRole('status')).toHaveText('Muitas tentativas. Aguarde 90 segundos e tente novamente.');
    await expect(page.getByLabel('WhatsApp com DDD')).toHaveValue(data.whatsapp);
    await expect(button).toBeEnabled();
});
