/**
 * The code of a JavaScript or TypeScript recipe, read only. Colored by Monaco if it is loaded already;
 * the dialog does not load it only for this.
 */
import React, { useEffect, useRef } from 'react';

import { Box } from '@mui/material';

import type { ThemeType } from '@iobroker/gui-components';

interface CodePreviewProps {
    code: string;
    language: 'javascript' | 'typescript';
    themeType: ThemeType;
    /** Fill the height of the parent instead of a height of its own */
    fill?: boolean;
}

export default function CodePreview(props: CodePreviewProps): React.JSX.Element {
    const ref = useRef<HTMLPreElement>(null);

    useEffect(() => {
        const pre = ref.current;
        if (!pre) {
            return;
        }
        pre.textContent = props.code;
        const monaco = (window as any).monaco;
        if (!monaco?.editor?.colorize) {
            return;
        }
        let current = true;
        void monaco.editor
            .colorize(props.code, props.language, { theme: props.themeType === 'dark' ? 'vs-dark' : 'vs' })
            .then((html: string) => {
                if (current && ref.current) {
                    ref.current.innerHTML = html;
                }
            })
            .catch(() => {
                // the plain text stays
            });
        return () => {
            current = false;
        };
    }, [props.code, props.language, props.themeType]);

    return (
        <Box
            component="pre"
            ref={ref}
            sx={{
                m: 0,
                p: 1,
                fontFamily: 'monospace',
                fontSize: 12,
                lineHeight: 1.5,
                overflow: 'auto',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 1,
                bgcolor: 'action.hover',
                ...(props.fill ? { flex: 1, minHeight: 0 } : { maxHeight: 400 }),
            }}
        />
    );
}
