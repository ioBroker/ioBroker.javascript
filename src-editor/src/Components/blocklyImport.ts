import type { BlocklyType, BlockSvg, WorkspaceSvg } from './blockly-plugins';

/** How far imported blocks move if a block stands at their place already, so they do not hide it */
const OFFSET = 25;

/**
 * Whether every top-level block of the XML says where it wants to be, and not all at the same place, as the blocks
 * that an AI wrote do
 *
 * @param blocks the top-level blocks of the XML
 */
function havePlaces(blocks: Element[]): boolean {
    const places = new Set(blocks.map(block => `${block.getAttribute('x')},${block.getAttribute('y')}`));
    return blocks.every(block => block.hasAttribute('x') && block.hasAttribute('y')) && places.size === blocks.length;
}

/**
 * Adds the blocks of an XML to a workspace that may have blocks already.
 *
 * With `keepPlace`, blocks that say where they want to be come to that place: `appendDomToWorkspace()` puts everything
 * below the existing blocks, whatever `x` and `y` say (#1933). All others are stacked below the existing blocks.
 *
 * @param Blockly the Blockly namespace
 * @param workspace the workspace to add the blocks to
 * @param xml the `<xml>` element with the blocks
 * @param keepPlace whether `x` and `y` of the blocks count
 * @returns the new top-level blocks
 */
export function addBlocksToWorkspace(
    Blockly: BlocklyType,
    workspace: WorkspaceSvg,
    xml: Element,
    keepPlace: boolean,
): BlockSvg[] {
    const toBlocks = (ids: string[]): BlockSvg[] =>
        ids.map(id => workspace.getBlockById(id)).filter((block): block is BlockSvg => !!block);

    if (keepPlace && havePlaces(Array.from(xml.querySelectorAll(':scope > block')))) {
        const taken = workspace.getTopBlocks(false).map(block => block.getRelativeToSurfaceXY());
        const newBlocks = toBlocks(Blockly.Xml.domToWorkspace(xml, workspace));

        // e.g. blocks that were exported from this script: all move together, their layout stays
        const places = newBlocks.map(block => block.getRelativeToSurfaceXY());
        let offset = 0;
        while (places.some(p => taken.some(t => Math.hypot(t.x - p.x - offset, t.y - p.y - offset) < OFFSET / 2))) {
            offset += OFFSET;
        }
        if (offset) {
            newBlocks.forEach(block => block.moveBy(offset, offset));
        }
        return newBlocks;
    }

    const newBlocks = toBlocks(Blockly.Xml.appendDomToWorkspace(xml, workspace));
    // one below the other, with the real heights
    let y = newBlocks[0]?.getRelativeToSurfaceXY().y;
    for (const block of newBlocks) {
        block.moveBy(0, y - block.getRelativeToSurfaceXY().y);
        y += block.getHeightWidth().height + 20;
    }
    return newBlocks;
}
