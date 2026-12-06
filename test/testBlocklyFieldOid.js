/**
 * The object-ID field (`blockly-plugins/blocks/field_oid.ts`).
 *
 * A second object ID added with the gear of "Trigger on" showed no text, only the blue "=" of the
 * value display, and a click on it toggled "=" and "×" instead of opening the ID dialog. Blockly's
 * Field constructor calls `setValue()`, which set the text, and the class fields of `FieldOID`,
 * initialized only after `super()` returned, reset it. Only loading the block again restored it.
 * And the "=" was shown for the placeholder too, which has no value.
 *
 * Run: mocha test/testBlocklyFieldOid.js --exit
 */
const assert = require('node:assert').strict;
const { createBlocklyEnvironment } = require('./blockly/env');

const STATE_ID = 'test.0.temperature';
const FETCHED_ID = 'test.0.humidity';

describe('Blockly object-ID field', function () {
    // Loading Blockly plus the block definitions into jsdom is not instant
    this.timeout(120000);

    let env;
    let Blockly;
    let workspace;

    before(() => {
        env = createBlocklyEnvironment();
        Blockly = env.Blockly;

        // jsdom has no SVG layout: the mutator bubble measures the block, the field its text
        env.window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 120, height: 40 });
        env.window.SVGElement.prototype.getComputedTextLength = () => 60;

        env.window.main.objects[STATE_ID] = { _id: STATE_ID, type: 'state', common: { name: 'Temperature' } };
        // like the editor: an object that is not cached yet comes from the server, asynchronously
        env.window.main.getObject = (id, cb) =>
            env.window.setTimeout(
                () => cb?.(null, id === FETCHED_ID ? { _id: id, type: 'state', common: { name: 'Humidity' } } : null),
                0,
            );

        const container = env.window.document.createElement('div');
        container.style.width = '900px';
        container.style.height = '700px';
        env.window.document.body.appendChild(container);

        // the same renderer and theme the editor injects with
        workspace = Blockly.inject(container, { renderer: 'thrasos', theme: 'classic', sounds: false });
    });

    after(() => workspace?.dispose());

    /** Waits until Blockly has rendered and fired the events of a change, and the timeouts after that */
    async function settle(ms = 0) {
        await Blockly.renderManagement.finishQueuedRenders();
        // Blockly fires the events of a change from the next frame (see testBlocklyProcedureArgs.js)
        await new Promise(resolve => env.window.requestAnimationFrame(() => env.window.setTimeout(resolve, ms)));
    }

    /** A rendered `field_oid` block, made by code like the shadows the trigger blocks attach */
    function newOidField() {
        const block = workspace.newBlock('field_oid');
        block.setShadow(false);
        block.initSvg();
        block.render();
        return block.getField('oid');
    }

    /** The symbol of the value badge ("=" or "×"), or null if the field has none */
    function badgeOf(field) {
        // the badge carries a <title> as tooltip, so its own symbol is the first text node
        const badge = Array.from(field.fieldGroup_.querySelectorAll('text')).find(text =>
            ['=', '×'].includes(text.firstChild?.nodeValue),
        );
        return badge ? badge.firstChild.nodeValue : null;
    }

    it('shows its placeholder when made by code', () => {
        const field = newOidField();
        const placeholder = field.getValue();
        assert.ok(placeholder, 'the field has a placeholder value');
        assert.equal(field.getDisplayText_(), placeholder.replace(/\s/g, Blockly.Field.NBSP));
    });

    it('shows no value badge for the placeholder', () => {
        assert.equal(badgeOf(newOidField()), null);
    });

    it('shows the name and the value badge for a cached state', () => {
        const field = newOidField();
        field.setValue(STATE_ID);
        assert.equal(field.getDisplayText_(), 'Temperature');
        assert.equal(badgeOf(field), '=');
    });

    it('shows the value badge once the object of an ID is fetched', async () => {
        const field = newOidField();
        field.setValue(FETCHED_ID);
        assert.equal(badgeOf(field), null, 'not before the object is known');
        await settle();
        assert.equal(field.getDisplayText_(), 'Humidity');
        assert.equal(badgeOf(field), '=');
    });

    it('gives the object ID added with the gear of "Trigger on" its placeholder', async () => {
        const trigger = Blockly.Xml.domToBlock(
            Blockly.utils.xml.textToDom(
                '<block type="on_ext"><mutation items="1"></mutation>' +
                    '<value name="OID0"><shadow type="field_oid"></shadow></value></block>',
            ),
            workspace,
        );
        await settle();

        // the gear: opening the bubble runs `decompose`, a block added to it makes Blockly run `compose`
        const icon = trigger.getIcon(Blockly.icons.MutatorIcon.TYPE);
        await icon.setBubbleVisible(true);
        const mutatorWorkspace = icon.getWorkspace();
        const container = mutatorWorkspace.getTopBlocks(false)[0];
        let connection = container.getInput('STACK').connection;
        while (connection.targetBlock()) {
            connection = connection.targetBlock().nextConnection;
        }
        const item = mutatorWorkspace.newBlock('on_ext_oid');
        item.initSvg();
        item.render();
        connection.connect(item.previousConnection);

        // `compose` runs in a change listener, and the shadow is attached 100 ms after that
        await settle();
        await settle(150);

        const added = trigger.getInputTargetBlock('OID1');
        assert.ok(added, 'the gear added a second object ID');
        assert.equal(added.type, 'field_oid');
        const field = added.getField('oid');
        assert.equal(field.getDisplayText_(), field.getValue().replace(/\s/g, Blockly.Field.NBSP));
        assert.notEqual(field.getDisplayText_(), Blockly.Field.NBSP);
        assert.equal(badgeOf(field), null);
    });
});
