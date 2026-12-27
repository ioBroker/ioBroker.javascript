import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    Button,
    Dialog,
    DialogActions,
    DialogContent,
    DialogTitle,
    FormControl,
    InputLabel,
    LinearProgress,
    Link,
    MenuItem,
    Select,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableRow,
    TextField,
    ToggleButton,
    ToggleButtonGroup,
    Tooltip,
    useTheme,
} from '@mui/material';
import { Close as IconClose, Refresh as IconRefresh } from '@mui/icons-material';
import { I18n, type AdminConnection } from '@iobroker/gui-components';

import {
    formatElapsed,
    heatLegend,
    heatStep,
    mergeRuns,
    scriptRows,
    WEEKDAYS,
    type RunCell,
    type RunMetric,
    type RunStatisticsAnswer,
} from '../runStatistics';

const ANSWER_TIMEOUT = 15_000;
/** Whole weeks, so each weekday counts equally often */
const PERIODS = [7, 14, 28];
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const ALL = 'all';

/** One hue from "few" to "many": the lowest step is next to the background, so it is dark in a dark theme */
const HEAT_LIGHT = ['#b6d5f8', '#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96'];
const HEAT_DARK = [...HEAT_LIGHT].reverse();

const styles: Record<string, React.CSSProperties> = {
    content: { display: 'flex', flexDirection: 'column', gap: 16 },
    line: { display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' },
    scroll: { overflowX: 'auto' },
    heatmap: { borderCollapse: 'separate', borderSpacing: 2, width: '100%', minWidth: 760, tableLayout: 'fixed' },
    head: { fontWeight: 'normal', fontSize: 12, opacity: 0.8 },
    day: { fontWeight: 'normal', fontSize: 12, opacity: 0.8, textAlign: 'left', width: 44 },
    cell: { display: 'block', width: '100%', height: 26, padding: 0, borderRadius: 3, cursor: 'pointer' },
    legend: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontSize: 12 },
    legendItem: { display: 'inline-flex', alignItems: 'center', gap: 4 },
    swatch: { display: 'inline-block', width: 16, height: 16, borderRadius: 3, boxSizing: 'border-box' },
    small: { fontSize: 13, opacity: 0.8 },
};

interface DialogRunStatisticsProps {
    socket: AdminConnection;
    instances: number[];
    scripts: Record<string, unknown>;
    /** Opens a script in the editor */
    onEdit?: (id: string) => void;
    onClose: () => void;
}

/** The answer of an instance; null if it did not answer, e.g. because it does not run or is too old */
async function ask(socket: AdminConnection, instance: number, days: number): Promise<RunStatisticsAnswer | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const noAnswer = new Promise<null>(resolve => {
        timer = setTimeout(() => resolve(null), ANSWER_TIMEOUT);
    });
    try {
        // a stopped instance would only be noticed after the timeout
        const alive = await Promise.race([socket.getState(`system.adapter.javascript.${instance}.alive`), noAnswer]);
        if (!alive?.val) {
            return null;
        }
        const answer: RunStatisticsAnswer | null = await Promise.race([
            socket.sendTo(`javascript.${instance}`, 'getRunStatistics', { days }),
            noAnswer,
        ]);
        return typeof answer?.enabled === 'boolean' ? answer : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/** How often the scripts run and fail, by weekday and hour */
const DialogRunStatistics: React.FC<DialogRunStatisticsProps> = ({ socket, instances, scripts, onEdit, onClose }) => {
    const dark = useTheme().palette.mode === 'dark';
    const language = I18n.getLanguage();
    const [days, setDays] = useState(PERIODS[0]);
    const [instance, setInstance] = useState(ALL);
    const [filter, setFilter] = useState('');
    const [metric, setMetric] = useState<RunMetric>('runs');
    const [view, setView] = useState<'heatmap' | 'table'>('heatmap');
    const [selected, setSelected] = useState<number | null>(null);
    const [answers, setAnswers] = useState<{ instance: number; answer: RunStatisticsAnswer | null }[] | null>(null);
    const [reload, setReload] = useState(0);

    const instanceKey = instances.join();
    useEffect(() => {
        let closed = false;
        setAnswers(null);
        const ids = instanceKey ? instanceKey.split(',').map(Number) : [];
        void Promise.all(ids.map(async id => ({ instance: id, answer: await ask(socket, id, days) }))).then(
            result => !closed && setAnswers(result),
        );
        return () => {
            closed = true;
        };
    }, [socket, instanceKey, days, reload]);

    const shown = useMemo(
        () => (answers || []).filter(item => instance === ALL || item.instance === Number(instance)),
        [answers, instance],
    );
    const { cells, scripts: counted } = useMemo(
        () =>
            mergeRuns(
                shown.flatMap(({ answer }) => answer || []),
                filter,
            ),
        [shown, filter],
    );
    const rows = useMemo(() => scriptRows(counted, selected, metric), [counted, selected, metric]);
    const max = Math.max(...cells.map(cell => cell[metric]));
    const total = selected === null ? cells : [cells[selected]];
    const runs = total.reduce((sum, cell) => sum + cell.runs, 0);
    const errors = total.reduce((sum, cell) => sum + cell.errors, 0);
    const isRecorded = cells.some(cell => cell.recordedMs);

    const number = useCallback((value: number): string => value.toLocaleString(language), [language]);
    // 2026-01-04 was a Sunday
    const weekday = (day: number, format: 'short' | 'long'): string =>
        new Date(2026, 0, 4 + day).toLocaleDateString(language, { weekday: format });
    const cellName = (cell: number): string => {
        const hour = String(cell % 24).padStart(2, '0');
        return `${weekday(Math.floor(cell / 24), 'long')} ${hour}:00–${hour}:59`;
    };
    const describe = (cell: RunCell): string =>
        cell.recordedMs
            ? I18n.t('stat_cell', number(cell.runs), number(cell.errors), formatHours(cell.recordedMs, language))
            : I18n.t('stat_not_recorded');

    const border = dark ? '#ffffff38' : '#00000030';
    const notRecorded: React.CSSProperties = {
        background: `repeating-linear-gradient(135deg, transparent 0 3px, ${border} 3px 5px)`,
        border: `1px solid ${border}`,
    };
    const color = (step: number): React.CSSProperties =>
        step
            ? { background: (dark ? HEAT_DARK : HEAT_LIGHT)[step - 1], border: '1px solid transparent' }
            : { background: 'transparent', border: `1px solid ${border}` };

    const select = (cell: number): void => setSelected(selected === cell ? null : cell);

    const renderHeatmap = (): React.JSX.Element => (
        <div>
            <div style={styles.scroll}>
                <table style={styles.heatmap}>
                    <thead>
                        <tr>
                            <td style={{ width: 44 }} />
                            {HOURS.map(hour => (
                                <th
                                    key={hour}
                                    scope="col"
                                    style={styles.head}
                                >
                                    {hour}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {WEEKDAYS.map(day => (
                            <tr key={day}>
                                <th
                                    scope="row"
                                    style={styles.day}
                                >
                                    {weekday(day, 'short')}
                                </th>
                                {HOURS.map(hour => {
                                    const index = day * 24 + hour;
                                    const cell = cells[index];
                                    return (
                                        <td
                                            key={hour}
                                            style={{ padding: 0 }}
                                        >
                                            <Tooltip title={`${cellName(index)}: ${describe(cell)}`}>
                                                <button
                                                    type="button"
                                                    aria-pressed={selected === index}
                                                    onClick={() => select(index)}
                                                    style={{
                                                        ...styles.cell,
                                                        ...(cell.recordedMs || cell[metric]
                                                            ? color(heatStep(cell[metric], max))
                                                            : notRecorded),
                                                        ...(selected === index
                                                            ? { outline: '2px solid currentColor', color: 'inherit' }
                                                            : undefined),
                                                    }}
                                                />
                                            </Tooltip>
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div style={styles.legend}>
                <span style={styles.legendItem}>
                    <span style={{ ...styles.swatch, ...notRecorded }} />
                    {I18n.t('stat_not_recorded')}
                </span>
                <span style={styles.legendItem}>
                    <span style={{ ...styles.swatch, ...color(0) }} />0
                </span>
                {heatLegend(max).map(({ step, from, to }) => (
                    <span
                        key={step}
                        style={styles.legendItem}
                    >
                        <span style={{ ...styles.swatch, ...color(step) }} />
                        {from === to ? number(from) : `${number(from)}–${number(to)}`}
                    </span>
                ))}
            </div>
        </div>
    );

    const renderTable = (): React.JSX.Element => (
        <div style={{ maxHeight: 280, overflow: 'auto', flexShrink: 0 }}>
            <Table
                size="small"
                stickyHeader
            >
                <TableHead>
                    <TableRow>
                        <TableCell>{I18n.t('stat_hour')}</TableCell>
                        <TableCell align="right">{I18n.t('stat_runs')}</TableCell>
                        <TableCell align="right">{I18n.t('stat_errors')}</TableCell>
                        <TableCell align="right">{I18n.t('stat_recorded')}</TableCell>
                    </TableRow>
                </TableHead>
                <TableBody>
                    {WEEKDAYS.flatMap(day => HOURS.map(hour => day * 24 + hour)).map(index => {
                        const cell = cells[index];
                        return (
                            <TableRow
                                key={index}
                                hover
                                selected={selected === index}
                            >
                                <TableCell>
                                    <Link
                                        component="button"
                                        color="inherit"
                                        onClick={() => select(index)}
                                    >
                                        {cellName(index)}
                                    </Link>
                                </TableCell>
                                <TableCell align="right">{cell.recordedMs ? number(cell.runs) : '–'}</TableCell>
                                <TableCell align="right">{cell.recordedMs ? number(cell.errors) : '–'}</TableCell>
                                <TableCell align="right">
                                    {cell.recordedMs
                                        ? formatHours(cell.recordedMs, language)
                                        : I18n.t('stat_not_recorded')}
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );

    const renderScripts = (): React.JSX.Element => (
        <div>
            <div style={styles.line}>
                <b>{selected === null ? I18n.t('stat_period', days) : cellName(selected)}</b>
                <span>{I18n.t('stat_total', number(runs), number(errors))}</span>
                {selected !== null ? (
                    <Button
                        size="small"
                        onClick={() => setSelected(null)}
                    >
                        {I18n.t('stat_show_all')}
                    </Button>
                ) : null}
            </div>
            {rows.length ? (
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <TableCell>{I18n.t('stat_script')}</TableCell>
                            <TableCell align="right">{I18n.t('stat_runs')}</TableCell>
                            <TableCell align="right">{I18n.t('stat_events')}</TableCell>
                            <TableCell align="right">{I18n.t('stat_schedules')}</TableCell>
                            <TableCell align="right">{I18n.t('stat_errors')}</TableCell>
                            <TableCell align="right">
                                <Tooltip title={I18n.t('stat_elapsed_help')}>
                                    <span>{I18n.t('stat_elapsed')}</span>
                                </Tooltip>
                            </TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {rows.map(row => {
                            const name = row.id.replace(/^script\.js\./, '');
                            return (
                                <TableRow key={row.id}>
                                    <TableCell style={{ wordBreak: 'break-word' }}>
                                        {!scripts[row.id] ? (
                                            `${name} (${I18n.t('stat_deleted')})`
                                        ) : onEdit ? (
                                            <Link
                                                component="button"
                                                style={{ textAlign: 'left' }}
                                                onClick={() => {
                                                    onClose();
                                                    onEdit(row.id);
                                                }}
                                            >
                                                {name}
                                            </Link>
                                        ) : (
                                            name
                                        )}
                                    </TableCell>
                                    <TableCell align="right">{number(row.runs)}</TableCell>
                                    <TableCell align="right">{number(row.events)}</TableCell>
                                    <TableCell align="right">{number(row.schedules)}</TableCell>
                                    <TableCell align="right">{number(row.errors)}</TableCell>
                                    <TableCell align="right">
                                        {row.averageMs === null ? '–' : formatElapsed(row.averageMs, language)}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            ) : (
                <div style={styles.small}>
                    {total.some(cell => cell.recordedMs) ? I18n.t('stat_nothing') : I18n.t('stat_not_recorded')}
                </div>
            )}
        </div>
    );

    const names = (list: { instance: number }[]): string => list.map(item => `javascript.${item.instance}`).join(', ');
    const silent = shown.filter(item => !item.answer);
    const off = shown.filter(item => item.answer && !item.answer.enabled);

    return (
        <Dialog
            open
            maxWidth="lg"
            fullWidth
            onClose={onClose}
        >
            <DialogTitle>{I18n.t('stat_title')}</DialogTitle>
            <DialogContent style={styles.content}>
                <div style={{ ...styles.line, paddingTop: 8 }}>
                    <FormControl variant="standard">
                        <InputLabel id="run-statistics-days">{I18n.t('stat_days')}</InputLabel>
                        <Select
                            variant="standard"
                            labelId="run-statistics-days"
                            value={days}
                            onChange={e => setDays(Number(e.target.value))}
                            style={{ minWidth: 130 }}
                        >
                            {PERIODS.map(period => (
                                <MenuItem
                                    key={period}
                                    value={period}
                                >
                                    {I18n.t('stat_period', period)}
                                </MenuItem>
                            ))}
                        </Select>
                    </FormControl>
                    {instances.length > 1 ? (
                        <FormControl variant="standard">
                            <InputLabel id="run-statistics-instance">{I18n.t('stat_instance')}</InputLabel>
                            <Select
                                variant="standard"
                                labelId="run-statistics-instance"
                                value={instance}
                                onChange={e => setInstance(e.target.value)}
                                style={{ minWidth: 130 }}
                            >
                                <MenuItem value={ALL}>{I18n.t('stat_all')}</MenuItem>
                                {instances.map(id => (
                                    <MenuItem
                                        key={id}
                                        value={String(id)}
                                    >
                                        {`javascript.${id}`}
                                    </MenuItem>
                                ))}
                            </Select>
                        </FormControl>
                    ) : null}
                    <TextField
                        variant="standard"
                        label={I18n.t('stat_script')}
                        value={filter}
                        onChange={e => setFilter(e.target.value)}
                    />
                    <ToggleButtonGroup
                        size="small"
                        exclusive
                        value={metric}
                        onChange={(_e, value: RunMetric | null) => value && setMetric(value)}
                    >
                        <ToggleButton value="runs">{I18n.t('stat_runs')}</ToggleButton>
                        <ToggleButton value="errors">{I18n.t('stat_errors')}</ToggleButton>
                    </ToggleButtonGroup>
                    <ToggleButtonGroup
                        size="small"
                        exclusive
                        value={view}
                        onChange={(_e, value: 'heatmap' | 'table' | null) => value && setView(value)}
                    >
                        <ToggleButton value="heatmap">{I18n.t('stat_heatmap')}</ToggleButton>
                        <ToggleButton value="table">{I18n.t('stat_table')}</ToggleButton>
                    </ToggleButtonGroup>
                </div>
                {!answers ? <LinearProgress /> : null}
                {silent.length ? <Alert severity="warning">{I18n.t('stat_no_answer', names(silent))}</Alert> : null}
                {off.length ? <Alert severity="info">{I18n.t('stat_off', names(off))}</Alert> : null}
                {answers && isRecorded ? (
                    <>
                        {view === 'heatmap' ? renderHeatmap() : renderTable()}
                        {renderScripts()}
                        <div style={styles.small}>{I18n.t('stat_help')}</div>
                    </>
                ) : null}
            </DialogContent>
            <DialogActions>
                <Button
                    variant="contained"
                    startIcon={<IconRefresh />}
                    disabled={!answers}
                    onClick={() => setReload(reload + 1)}
                >
                    {I18n.t('stat_refresh')}
                </Button>
                <Button
                    variant="contained"
                    color="grey"
                    startIcon={<IconClose />}
                    onClick={onClose}
                >
                    {I18n.t('Close')}
                </Button>
            </DialogActions>
        </Dialog>
    );
};

function formatHours(ms: number, language: string): string {
    return `${(ms / 3_600_000).toLocaleString(language, { maximumFractionDigits: 1 })} h`;
}

export default DialogRunStatistics;
