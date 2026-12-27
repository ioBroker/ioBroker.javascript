import { BlockSvg, Events, FieldImage, type Block, type Connection } from 'blockly/core';

/** Only the direct statement chain is considered; nested input blocks move with their parent. */
export function statementChain(first: Block | null): Block[] {
    const chain: Block[] = [];
    for (let block = first; block; block = block.getNextBlock()) {
        chain.push(block);
    }
    return chain;
}

export function commentChains(wrapper: Block): { inside: Block[]; outside: Block[] } {
    return {
        inside: statementChain(wrapper.getInputTargetBlock('STACK')),
        outside: statementChain(wrapper.getNextBlock()),
    };
}

/** Signed number of direct siblings to move, snapped at each block's midpoint. */
export function snappedCommentResize(delta: number, inside: number[], outside: number[]): number {
    const heights = delta < 0 ? [...inside].reverse() : outside;
    let distance = Math.abs(delta);
    let count = 0;
    for (const height of heights) {
        if (distance < height / 2) {
            break;
        }
        count++;
        distance -= height;
    }
    return delta < 0 && count ? -count : count;
}

/** Preserve the flattened statement order and all nested inputs. Preflight every new connection. */
export function resizeComment(wrapper: Block, count: number): boolean {
    // Disabled wrappers skip their children in the generator. Resizing one could change execution.
    if (!wrapper.isEnabled()) {
        return false;
    }
    const { inside, outside } = commentChains(wrapper);
    const input = wrapper.getInput('STACK')?.connection;
    const next = wrapper.nextConnection;
    if (
        !input ||
        !next ||
        !Number.isInteger(count) ||
        count === 0 ||
        count > outside.length ||
        -count > inside.length
    ) {
        return false;
    }

    const all = [...inside, ...outside];
    const split = inside.length + count;
    const first = all[0];
    const insideLast = all[split - 1];
    const outsideFirst = all[split];
    const oldInsideLast = inside[inside.length - 1];
    const oldHead = outside[0];
    const checker = wrapper.workspace.connectionChecker;
    const allowed = (a: Connection | null | undefined, b: Connection | null | undefined): boolean =>
        !!a && !!b && checker.doTypeChecks(a, b);

    // Every existing chain edge is preserved except at the old/new boundary.
    if (split > 0 && !allowed(input, first.previousConnection)) {
        return false;
    }
    if (outsideFirst && !allowed(next, outsideFirst.previousConnection)) {
        return false;
    }
    if (oldInsideLast && oldHead && !allowed(oldInsideLast.nextConnection, oldHead.previousConnection)) {
        return false;
    }

    const previousGroup = Events.getGroup();
    if (!previousGroup) {
        Events.setGroup(true);
    }
    try {
        // Detach the old outer stack and the new boundary before reconnecting; this avoids
        // Blockly's automatic insertion/reparenting of occupied statement connections.
        if (next.isConnected()) {
            next.disconnect();
        }
        if (split === 0) {
            input.disconnect();
        } else if (insideLast.nextConnection?.isConnected()) {
            insideLast.nextConnection.disconnect();
        }
        if (oldInsideLast && oldHead) {
            oldInsideLast.nextConnection!.connect(oldHead.previousConnection!);
        } else if (!inside.length && split > 0) {
            input.connect(first.previousConnection!);
        }
        if (outsideFirst) {
            next.connect(outsideFirst.previousConnection!);
        }
        return true;
    } finally {
        if (!previousGroup) {
            Events.setGroup(false);
        }
    }
}

/** A non-serialized resize grip in the lower row. The drag never moves actual blocks until release. */
export class CommentResizeField extends FieldImage {
    private cancelDrag?: () => void;

    constructor(private readonly hint: string) {
        const svg =
            '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="12" viewBox="0 0 28 12"><rect width="28" height="12" fill="transparent"/><path d="M7 4h14M7 8h14" fill="none" stroke="#525252" stroke-width="1.5" stroke-linecap="round"/></svg>';
        super(`data:image/svg+xml,${encodeURIComponent(svg)}`, 28, 12, '↕');
    }

    override initView(): void {
        super.initView();
        const root = this.getSvgRoot();
        if (!root) {
            return;
        }
        root.style.cursor = 'ns-resize';
        root.style.touchAction = 'none';
        root.setAttribute('role', 'button');
        root.setAttribute('aria-label', this.hint);
        this.updateEditable();
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = this.hint;
        root.appendChild(title);
        root.addEventListener('pointerdown', this.onPointerDown, true);
        root.addEventListener('keydown', this.onKeyDown, true);
    }

    override updateEditable(): void {
        super.updateEditable();
        const root = this.getSvgRoot();
        if (root) {
            const editable = !!this.getEditableBlock();
            root.style.visibility = editable ? '' : 'hidden';
            root.setAttribute('tabindex', editable ? '0' : '-1');
            root.setAttribute('aria-disabled', String(!editable));
            if (!editable) {
                this.cancelDrag?.();
            }
        }
    }

    override dispose(): void {
        this.cancelDrag?.();
        const root = this.getSvgRoot();
        root?.removeEventListener('pointerdown', this.onPointerDown, true);
        root?.removeEventListener('keydown', this.onKeyDown, true);
        super.dispose();
    }

    private getEditableBlock(): BlockSvg | null {
        const block = this.getSourceBlock();
        return block instanceof BlockSvg &&
            block.isEditable() &&
            block.isEnabled() &&
            !block.isInFlyout &&
            !block.workspace.options.readOnly &&
            !block.isCollapsed()
            ? block
            : null;
    }

    private readonly onKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
            return;
        }
        const wrapper = this.getEditableBlock();
        if (wrapper) {
            event.preventDefault();
            event.stopImmediatePropagation();
            resizeComment(wrapper, event.key === 'ArrowDown' ? 1 : -1);
        }
    };

    private readonly onPointerDown = (event: PointerEvent): void => {
        const wrapper = this.getEditableBlock();
        if (!wrapper || event.button !== 0 || !event.isPrimary) {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        this.cancelDrag?.();
        // Safari does not necessarily focus an SVG control on pointerdown, especially after preventDefault.
        this.getSvgRoot()?.focus({ preventScroll: true });

        const { inside, outside } = commentChains(wrapper);
        const workspace = wrapper.workspace;
        const initialY = event.clientY;
        const scale = workspace.scale;
        const pointerId = event.pointerId;
        const height = (block: Block): number => Math.max(12, (block as BlockSvg).height);
        const innerHeights = inside.map(height);
        const outerHeights = outside.map(height);
        const previews: SVGRectElement[] = [];
        let count = 0;
        const clearPreview = (): void => {
            previews.splice(0).forEach(rect => rect.remove());
        };
        const sameTopology = (): boolean => {
            const now = commentChains(wrapper);
            return (
                now.inside.length === inside.length &&
                now.outside.length === outside.length &&
                now.inside.every((b, i) => b === inside[i]) &&
                now.outside.every((b, i) => b === outside[i])
            );
        };
        const preview = (moved: Block[]): void => {
            clearPreview();
            for (const block of moved as BlockSvg[]) {
                const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                rect.setAttribute('width', String(block.width));
                rect.setAttribute('height', String(block.height));
                rect.setAttribute('rx', '4');
                rect.setAttribute('fill', count > 0 ? '#15803d' : '#b45309');
                rect.setAttribute('fill-opacity', '0.2');
                rect.setAttribute('stroke', count > 0 ? '#15803d' : '#b45309');
                rect.setAttribute('stroke-width', '2');
                rect.setAttribute('stroke-dasharray', '4 3');
                rect.setAttribute('pointer-events', 'none');
                block.getSvgRoot().appendChild(rect);
                previews.push(rect);
            }
        };
        const controller = new AbortController();
        const cleanup = (): void => {
            clearPreview();
            controller.abort();
            this.cancelDrag = undefined;
        };
        const move = (e: PointerEvent): void => {
            if (e.pointerId !== pointerId) {
                return;
            }
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!this.getEditableBlock() || workspace.scale !== scale || !sameTopology()) {
                cleanup();
                return;
            }
            const nextCount = snappedCommentResize((e.clientY - initialY) / scale, innerHeights, outerHeights);
            if (nextCount !== count) {
                count = nextCount;
                preview(count > 0 ? outside.slice(0, count) : count < 0 ? inside.slice(count) : []);
            }
        };
        const release = (e: PointerEvent): void => {
            if (e.pointerId !== pointerId) {
                return;
            }
            move(e);
            if (this.cancelDrag === cleanup) {
                cleanup();
                if (this.getEditableBlock() && sameTopology()) {
                    resizeComment(wrapper, count);
                }
            }
        };
        const cancel = (e: PointerEvent): void => {
            if (e.pointerId === pointerId) {
                cleanup();
            }
        };
        const key = (e: KeyboardEvent): void => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopImmediatePropagation();
                cleanup();
            }
        };
        const options = { capture: true, signal: controller.signal };
        window.addEventListener('pointermove', move, { ...options, passive: false });
        window.addEventListener('pointerup', release, options);
        window.addEventListener('pointercancel', cancel, options);
        window.addEventListener('keydown', key, options);
        window.addEventListener('blur', cleanup, options);
        this.cancelDrag = cleanup;
    };
}
