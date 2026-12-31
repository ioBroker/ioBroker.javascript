const assert = require('node:assert').strict;
const { findPlainSecrets } = require('../build/lib/plainSecrets');
const { healthFindings } = require('../build/lib/health');

/** Passwords in plain text in the scripts, for the system health of admin (#2547) */
describe('Passwords in plain text in the source of a script', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----';
    const lines = source => findPlainSecrets(source, 'Javascript/js').lines;

    /** A Blockly script as the editor saves it */
    const blockly = (xml, code = "log('x');") =>
        `${code}\n//${Buffer.from(encodeURIComponent(`<xml xmlns="https://developers.google.com/blockly/xml">${xml}</xml>`)).toString('base64')}`;
    const secretBlock =
        '<block type="secret"><field name="NAME">Mail</field><field name="ATTR">password</field></block>';
    const text = value => `<field name="TEXT">${value}</field>`;
    const setVariable = (name, input) =>
        `<block type="variables_set"><field name="VAR" id="1">${name}</field><value name="VALUE">${input}</value></block>`;

    for (const source of [
        "const password = 'Geheim1';",
        'let mqttPassword: string = "Geheim1";',
        "const cfg = { user: 'x', pass: 'Geheim1' };",
        '{"token": "abc123def"}',
        "cfg['apiKey'] = `abc123def`;",
        "// const pwd = 'Geheim1';",
        "const secret = 'It\\'s1234';",
        "httpGet('http://admin:Geheim1@camera.local/');",
        "httpGet('http://camera.local/?usr=admin&pwd=Geheim1&x=1');",
        `headers: { Authorization: 'Basic ${Buffer.from('admin:Geheim1').toString('base64')}' }`,
        "headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.abc' }",
        `const key = '${pem}';`,
    ]) {
        it(`finds ${source.substring(0, 60)}`, () => assert.deepEqual(lines(source), [1]));
    }

    for (const source of [
        "const password = SECRETS['mail'].password;",
        'httpGet(`http://camera.local/?password=${SECRETS.Cam.key}`);',
        'httpGet(`http://admin:${SECRETS.Cam.key}@camera.local/`);',
        "httpGet('http://camera.local/?token=' + token);",
        "const password = getState('0_userdata.0.mail.password').val;",
        "const token = '0_userdata.0.mail.token';",
        "const secret = 'system.credentials.mail';",
        "const password = '';",
        "const password = 'abc';",
        'const pwd = `${a}${b}12`;',
        "{ type: 'password', password: 'Please enter the password' }",
        "const password = '******';",
        "const password = '$/aes-192-cbc:0123456789abcdef:0123456789abcdef';",
        "log('Basic authentication required, Bearer authentication');",
        "const bypass = 'function1';",
        'const url = "http://camera.local:8080/a@b";',
    ]) {
        it(`does not take ${source.substring(0, 60)} for one`, () => assert.deepEqual(lines(source), []));
    }

    it('tells every line once, also with Windows line ends', () => {
        const two = "a.password = 'Geheim1'; b.password = 'Geheim2';";
        assert.deepEqual(lines(`${two}\n\nlog('x');\n${two}`), [1, 4]);
        assert.deepEqual(lines(`log('x');\r\n${two}\r\n`), [2]);
    });

    it('finds a password in the code of a Blockly script', () => {
        const source = blockly(
            setVariable('password', `<shadow type="text">${text('Geheim1')}</shadow>`),
            "var password;\n\npassword = 'Geheim1';",
        );
        assert.deepEqual(findPlainSecrets(source, 'Blockly'), { lines: [3], hidden: false });
    });

    it('finds a password that is left below another Blockly block', () => {
        const covered = value => `<shadow type="text">${text(value)}</shadow>${secretBlock}`;
        for (const xml of [
            setVariable('password', covered('Geheim1')),
            // inside of other blocks
            `<block type="on"><statement name="STATEMENT">${setVariable('password', covered('Geheim1'))}</statement></block>`,
            // the parameters of sendTo have their names in the mutation
            `<block type="sendto_custom"><mutation items="host,password"></mutation><value name="ARG0"><shadow type="text">${text('localhost')}</shadow></value><value name="ARG1">${covered('Geheim1')}</value></block>`,
            // a pattern in the text itself
            `<block type="http_get"><value name="URL">${covered('http://camera.local/?usr=a&amp;pwd=Geheim1')}</value></block>`,
        ]) {
            assert.deepEqual(findPlainSecrets(blockly(xml), 'Blockly'), { lines: [], hidden: true }, xml);
            // only the editor of Blockly writes that
            assert.equal(findPlainSecrets(blockly(xml), 'Javascript/js').hidden, false);
        }
        for (const xml of [
            setVariable('password', covered('')),
            setVariable('password', covered('Please enter it')),
            setVariable('room', covered('Kitchen')),
            // visible: that is in the code
            setVariable('password', `<shadow type="text">${text('Geheim1')}</shadow>`),
            // the text of the block on top and of the block around it
            setVariable(
                'password',
                `<shadow type="text">${text('')}</shadow><block type="text">${text('Geheim1')}</block>`,
            ),
            '',
        ]) {
            assert.equal(findPlainSecrets(blockly(xml), 'Blockly').hidden, false, xml);
        }
    });

    it('takes a Blockly script without or with damaged XML', () => {
        for (const source of ['', "log('x');", '//', '//%%%', `//${Buffer.from('%E0%A4%A').toString('base64')}`]) {
            assert.deepEqual(findPlainSecrets(source, 'Blockly'), { lines: [], hidden: false });
        }
    });

    it('stays fast with texts that are made to be slow', () => {
        const started = Date.now();
        for (const source of [
            'token'.repeat(200_000),
            "password = '".repeat(90_000),
            '://a:'.repeat(200_000),
            `Basic ${'A'.repeat(1_000_000)}`,
            `secret${' '.repeat(20)}`.repeat(40_000),
            `pwd='${'\\'.repeat(1_000_000)}`,
            blockly('<value name="'.repeat(50_000)),
            blockly('<value name="A"><shadow><block>'.repeat(30_000)),
        ]) {
            findPlainSecrets(source, 'Blockly');
        }
        assert.ok(Date.now() - started < 5_000, `${Date.now() - started} ms`);
    });

    it('is one finding per script in the area security, without the value', () => {
        const source = Array(7).fill("const password = 'Geheim1';").join('\n');
        const findings = healthFindings({
            scripts: [],
            plainSecrets: [
                { id: 'script.js.common.Mail', name: 'Mail', ...findPlainSecrets(source) },
                { id: 'script.js.common.Camera', name: 'Camera', lines: [3], hidden: true },
                { id: 'script.js.common.Blockly', name: 'Blockly', lines: [], hidden: true },
            ],
        });
        assert.deepEqual(
            findings.map(f => [f.check, f.severity, f.lens, f.subject]),
            ['Mail', 'Camera', 'Blockly'].map(name => ['plainSecret', 'info', 'security', `script.js.common.${name}`]),
        );
        assert.ok(findings[0].message.en.endsWith('Lines: 1, 2, 3, 4, 5, …'), findings[0].message.en);
        assert.ok(findings[1].message.de.endsWith('Zeilen: 3'), findings[1].message.de);
        assert.ok(findings[2].message.en.includes('below a block'), findings[2].message.en);
        assert.equal(findings[0].link, '#tab-javascript/script/script.js.common.Mail');
        assert.ok(!JSON.stringify(findings).includes('Geheim1'));
        for (const finding of findings) {
            assert.equal(Object.keys(finding.title).length, 11);
            for (const message of Object.values(finding.message)) {
                // admin cuts longer ones
                assert.ok(message.length <= 500 && !message.includes('%s'), message);
            }
        }
    });
});
