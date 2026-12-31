/**
 * What javascript reports to the system health of admin 8.4 (message `getHealth`, `common.supportedMessages.health`):
 * what only the instance knows - scripts that are enabled but do not run, global scripts with errors, npm modules of
 * the settings that could not be installed, a mirror directory that does not work, Blockly scripts that do not wait,
 * passwords in plain text in the scripts.
 * A finding is a condition, not an event: it is reported as long as it is true, and admin drops it when it is no
 * longer reported. Admin checks itself what it can see from outside (instance not running, states that the scripts
 * use but that do not exist), so that is not reported here.
 */

import type { PlainSecrets } from './plainSecrets';

type Languages = 'en' | 'de' | 'ru' | 'pt' | 'nl' | 'fr' | 'it' | 'es' | 'pl' | 'uk' | 'zh-cn';
type Texts = Record<Languages, string>;

/** One finding, as admin wants it */
export interface HealthFinding {
    check: string;
    severity: 'error' | 'warning' | 'info';
    lens?: 'running' | 'config' | 'devices' | 'security' | 'recovery' | 'tidy';
    subject?: string;
    title: Texts;
    message: Texts;
    link?: string;
}

/**
 * Why an enabled script does not run:
 * - `limit` - stopped, because it called setState more often than the setting allows
 * - `syntax` - the code cannot be parsed
 * - `compile` - the TypeScript cannot be compiled
 * - `start` - the code threw an error while it started (the script is loaded, but did not get to its end)
 * - `waiting` - its start condition was not met in time (#2568)
 * - `paused` - it is paused, and the condition that ends the pause was not met in time (#2569)
 * - `other` - e.g. an unknown engine type
 */
export type ScriptProblemKind = 'limit' | 'syntax' | 'compile' | 'start' | 'waiting' | 'paused' | 'other';

export interface HealthScriptProblem {
    kind: ScriptProblemKind;
    /** The error, e.g. `script.js.common.Test:3: SyntaxError: Unexpected token ';'` */
    detail?: string;
    /** `limit`: the allowed setState calls per minute */
    limit?: number;
}

/** An enabled script of this instance, see {@link healthFindings} */
export interface HealthScript {
    /** e.g. `script.js.common.Heating` */
    id: string;
    /** The name of the script in the language of the user */
    name: string;
    /** The script is loaded */
    running: boolean;
    /** Why it does not run (or why its start failed), if known */
    problem?: HealthScriptProblem;
    /** A Blockly script that waits "NaN" ms (#2471) */
    nanDelay?: boolean;
    /** The outdated functions the running script called, e.g. `request` */
    deprecated?: string[];
}

/** A script with passwords, tokens or keys in plain text: also a global one or one that is switched off */
export interface HealthPlainSecrets extends PlainSecrets {
    id: string;
    name: string;
}

/** A global script that is left out (`compile`) or that breaks every script (`syntax`) */
export interface GlobalScriptProblem {
    id: string;
    name: string;
    kind: 'syntax' | 'compile';
    detail?: string;
}

/**
 * Why the scripts are not mirrored to the directory of the settings:
 * - `forbidden` - the directory is one of ioBroker itself
 * - `create` - the directory cannot be created
 * - `access` - the directory cannot be reached (e.g. an unmounted share)
 * - `watch` - a folder cannot be watched, so changes on the disk are not taken over
 */
export interface MirrorProblem {
    kind: 'forbidden' | 'create' | 'access' | 'watch';
    /** The directory or folder */
    path: string;
    detail?: string;
}

/** What the instance knows, see {@link healthFindings} */
export interface HealthInput {
    /** The enabled scripts of this instance (not the global ones) that have something to report */
    scripts: HealthScript[];
    /** Global scripts with errors */
    globalScripts?: GlobalScriptProblem[];
    /** npm modules of the setting `libraries` that could not be installed */
    libraries?: { name: string; detail?: string }[];
    /** Why the scripts are not mirrored, if a mirror directory is set */
    mirror?: MirrorProblem | null;
    /** The scripts with passwords, tokens or keys in plain text */
    plainSecrets?: HealthPlainSecrets[];
    /** The admin tab of the script editor, default `tab-javascript` */
    tab?: string;
}

/** Admin takes no more of one instance */
export const MAX_HEALTH_FINDINGS = 20;

/** Errors are cut here: the log has them in full */
const MAX_DETAIL = 200;

/** So many lines of a script are named in one finding */
const MAX_LINES = 5;

const LANGUAGES: Languages[] = ['en', 'de', 'ru', 'pt', 'nl', 'fr', 'it', 'es', 'pl', 'uk', 'zh-cn'];

/** What replaces an outdated function: shown as it is, in every language */
const REPLACEMENTS: Record<string, string> = {
    request: "require('request') → httpGet() / httpPost()",
    email: "email() → sendTo('email', ...)",
    pushover: "pushover() → sendTo('pushover', ...)",
};

const TEXTS = {
    scriptNotRunningTitle: {
        en: 'Enabled scripts that do not run',
        de: 'Aktivierte Skripte, die nicht laufen',
        ru: 'Включённые скрипты, которые не работают',
        pt: 'Scripts ativados que não estão em execução',
        nl: 'Ingeschakelde scripts die niet draaien',
        fr: "Scripts activés qui ne s'exécutent pas",
        it: 'Script attivati che non sono in esecuzione',
        es: 'Scripts activados que no se ejecutan',
        pl: 'Włączone skrypty, które nie działają',
        uk: 'Увімкнені скрипти, які не працюють',
        'zh-cn': '已启用但未运行的脚本',
    },
    scriptLimit: {
        en: 'The script "%s" was stopped because it called setState more than %n times a minute',
        de: 'Das Skript "%s" wurde gestoppt, weil es setState mehr als %n-mal pro Minute aufgerufen hat',
        ru: 'Скрипт "%s" остановлен, потому что вызывал setState чаще %n раз в минуту',
        pt: 'O script "%s" foi parado porque chamou setState mais de %n vezes por minuto',
        nl: 'Het script "%s" is gestopt, omdat het setState meer dan %n keer per minuut aanriep',
        fr: 'Le script "%s" a été arrêté, car il a appelé setState plus de %n fois par minute',
        it: 'Lo script "%s" è stato fermato perché ha chiamato setState più di %n volte al minuto',
        es: 'El script "%s" se detuvo porque llamó a setState más de %n veces por minuto',
        pl: 'Skrypt "%s" został zatrzymany, ponieważ wywołał setState ponad %n razy na minutę',
        uk: 'Скрипт "%s" зупинено, бо він викликав setState частіше ніж %n разів на хвилину',
        'zh-cn': '脚本"%s"已被停止，因为它每分钟调用 setState 超过 %n 次',
    },
    scriptSyntax: {
        en: 'The script "%s" does not start because of a syntax error',
        de: 'Das Skript "%s" startet wegen eines Syntaxfehlers nicht',
        ru: 'Скрипт "%s" не запускается из-за синтаксической ошибки',
        pt: 'O script "%s" não inicia devido a um erro de sintaxe',
        nl: 'Het script "%s" start niet door een syntaxfout',
        fr: 'Le script "%s" ne démarre pas à cause d\'une erreur de syntaxe',
        it: 'Lo script "%s" non si avvia a causa di un errore di sintassi',
        es: 'El script "%s" no se inicia por un error de sintaxis',
        pl: 'Skrypt "%s" nie uruchamia się z powodu błędu składni',
        uk: 'Скрипт "%s" не запускається через синтаксичну помилку',
        'zh-cn': '脚本"%s"因语法错误无法启动',
    },
    scriptCompile: {
        en: 'The script "%s" does not start because its TypeScript cannot be compiled',
        de: 'Das Skript "%s" startet nicht, weil sein TypeScript nicht kompiliert werden kann',
        ru: 'Скрипт "%s" не запускается, потому что его TypeScript не компилируется',
        pt: 'O script "%s" não inicia porque o seu TypeScript não pode ser compilado',
        nl: 'Het script "%s" start niet, omdat de TypeScript niet kan worden gecompileerd',
        fr: 'Le script "%s" ne démarre pas, car son TypeScript ne peut pas être compilé',
        it: 'Lo script "%s" non si avvia perché il suo TypeScript non può essere compilato',
        es: 'El script "%s" no se inicia porque su TypeScript no se puede compilar',
        pl: 'Skrypt "%s" nie uruchamia się, ponieważ jego kodu TypeScript nie da się skompilować',
        uk: 'Скрипт "%s" не запускається, бо його TypeScript не компілюється',
        'zh-cn': '脚本"%s"无法启动，因为它的 TypeScript 无法编译',
    },
    scriptStart: {
        en: 'The script "%s" broke off at its start with an error',
        de: 'Das Skript "%s" ist beim Start mit einem Fehler abgebrochen',
        ru: 'Скрипт "%s" прервался при запуске с ошибкой',
        pt: 'O script "%s" foi interrompido ao iniciar com um erro',
        nl: 'Het script "%s" is bij het starten met een fout afgebroken',
        fr: 'Le script "%s" s\'est interrompu au démarrage avec une erreur',
        it: 'Lo script "%s" si è interrotto all\'avvio con un errore',
        es: 'El script "%s" se interrumpió al iniciarse con un error',
        pl: 'Skrypt "%s" przerwał działanie przy starcie z błędem',
        uk: 'Скрипт "%s" перервався під час запуску з помилкою',
        'zh-cn': '脚本"%s"在启动时因错误中止',
    },
    scriptWaiting: {
        en: 'The script "%s" is not running, because its start condition is not met',
        de: 'Das Skript "%s" läuft nicht, weil seine Startbedingung nicht erfüllt ist',
        ru: 'Скрипт "%s" не работает, так как не выполнено его условие запуска',
        pt: 'O script "%s" não está em execução porque a sua condição de início não está satisfeita',
        nl: 'Het script "%s" draait niet omdat niet aan de startvoorwaarde is voldaan',
        fr: 'Le script "%s" ne s\'exécute pas, car sa condition de démarrage n\'est pas remplie',
        it: 'Lo script "%s" non è in esecuzione perché la sua condizione di avvio non è soddisfatta',
        es: 'El script "%s" no se ejecuta porque no se cumple su condición de inicio',
        pl: 'Skrypt "%s" nie działa, ponieważ jego warunek uruchomienia nie jest spełniony',
        uk: 'Скрипт "%s" не працює, оскільки не виконано його умову запуску',
        'zh-cn': '脚本"%s"未运行，因为其启动条件未满足',
    },
    scriptPaused: {
        en: 'The script "%s" is still paused, because the condition to resume it is not met',
        de: 'Das Skript "%s" ist immer noch pausiert, weil die Bedingung zum Fortsetzen nicht erfüllt ist',
        ru: 'Скрипт "%s" всё ещё приостановлен, так как не выполнено условие продолжения',
        pt: 'O script "%s" continua em pausa porque a condição para o retomar não está satisfeita',
        nl: 'Het script "%s" is nog steeds gepauzeerd omdat niet aan de voorwaarde om te hervatten is voldaan',
        fr: 'Le script "%s" est toujours en pause, car la condition de reprise n\'est pas remplie',
        it: 'Lo script "%s" è ancora in pausa perché la condizione per riprenderlo non è soddisfatta',
        es: 'El script "%s" sigue en pausa porque no se cumple la condición para reanudarlo',
        pl: 'Skrypt "%s" jest nadal wstrzymany, ponieważ warunek wznowienia nie jest spełniony',
        uk: 'Скрипт "%s" досі призупинено, оскільки не виконано умову продовження',
        'zh-cn': '脚本"%s"仍处于暂停状态，因为恢复条件未满足',
    },
    scriptOther: {
        en: 'The script "%s" is enabled but does not run',
        de: 'Das Skript "%s" ist aktiviert, läuft aber nicht',
        ru: 'Скрипт "%s" включён, но не работает',
        pt: 'O script "%s" está ativado, mas não está em execução',
        nl: 'Het script "%s" is ingeschakeld, maar draait niet',
        fr: 'Le script "%s" est activé, mais ne s\'exécute pas',
        it: 'Lo script "%s" è attivato, ma non è in esecuzione',
        es: 'El script "%s" está activado, pero no se ejecuta',
        pl: 'Skrypt "%s" jest włączony, ale nie działa',
        uk: 'Скрипт "%s" увімкнено, але він не працює',
        'zh-cn': '脚本"%s"已启用，但未运行',
    },
    globalTitle: {
        en: 'Global scripts with errors',
        de: 'Globale Skripte mit Fehlern',
        ru: 'Глобальные скрипты с ошибками',
        pt: 'Scripts globais com erros',
        nl: 'Globale scripts met fouten',
        fr: 'Scripts globaux avec des erreurs',
        it: 'Script globali con errori',
        es: 'Scripts globales con errores',
        pl: 'Skrypty globalne z błędami',
        uk: 'Глобальні скрипти з помилками',
        'zh-cn': '有错误的全局脚本',
    },
    globalSyntax: {
        en: 'The global script "%s" has a syntax error, so no script can start',
        de: 'Das globale Skript "%s" hat einen Syntaxfehler, daher kann kein Skript starten',
        ru: 'В глобальном скрипте "%s" синтаксическая ошибка, поэтому ни один скрипт не может запуститься',
        pt: 'O script global "%s" tem um erro de sintaxe, por isso nenhum script pode iniciar',
        nl: 'Het globale script "%s" bevat een syntaxfout, dus geen enkel script kan starten',
        fr: 'Le script global "%s" contient une erreur de syntaxe, donc aucun script ne peut démarrer',
        it: 'Lo script globale "%s" contiene un errore di sintassi, quindi nessuno script può avviarsi',
        es: 'El script global "%s" tiene un error de sintaxis, por lo que ningún script puede iniciarse',
        pl: 'Skrypt globalny "%s" zawiera błąd składni, więc żaden skrypt nie może się uruchomić',
        uk: 'Глобальний скрипт "%s" містить синтаксичну помилку, тому жоден скрипт не може запуститися',
        'zh-cn': '全局脚本"%s"有语法错误，因此所有脚本都无法启动',
    },
    globalCompile: {
        en: 'The global script "%s" cannot be compiled and is left out, so scripts that use it fail',
        de: 'Das globale Skript "%s" lässt sich nicht kompilieren und wird weggelassen, daher scheitern Skripte, die es nutzen',
        ru: 'Глобальный скрипт "%s" не компилируется и пропускается, поэтому скрипты, которые его используют, не работают',
        pt: 'O script global "%s" não pode ser compilado e é omitido, por isso os scripts que o usam falham',
        nl: 'Het globale script "%s" kan niet worden gecompileerd en wordt weggelaten, dus scripts die het gebruiken mislukken',
        fr: 'Le script global "%s" ne peut pas être compilé et est ignoré, donc les scripts qui l\'utilisent échouent',
        it: 'Lo script globale "%s" non può essere compilato e viene escluso, quindi gli script che lo usano falliscono',
        es: 'El script global "%s" no se puede compilar y se omite, por lo que fallan los scripts que lo usan',
        pl: 'Skrypt globalny "%s" nie daje się skompilować i jest pomijany, więc skrypty, które go używają, nie działają',
        uk: 'Глобальний скрипт "%s" не компілюється і пропускається, тому скрипти, які його використовують, не працюють',
        'zh-cn': '全局脚本"%s"无法编译，已被跳过，因此使用它的脚本会出错',
    },
    libraryTitle: {
        en: 'npm modules that could not be installed',
        de: 'npm-Module, die nicht installiert werden konnten',
        ru: 'npm-модули, которые не удалось установить',
        pt: 'Módulos npm que não puderam ser instalados',
        nl: 'npm-modules die niet konden worden geïnstalleerd',
        fr: "Modules npm qui n'ont pas pu être installés",
        it: 'Moduli npm che non è stato possibile installare',
        es: 'Módulos npm que no se pudieron instalar',
        pl: 'Moduły npm, których nie udało się zainstalować',
        uk: 'npm-модулі, які не вдалося встановити',
        'zh-cn': '无法安装的 npm 模块',
    },
    library: {
        en: 'The npm module "%s" from the instance settings could not be installed, so scripts that require it fail',
        de: 'Das npm-Modul "%s" aus den Instanzeinstellungen konnte nicht installiert werden, daher scheitern Skripte, die es laden',
        ru: 'npm-модуль "%s" из настроек экземпляра не удалось установить, поэтому скрипты, которые его подключают, не работают',
        pt: 'O módulo npm "%s" das configurações da instância não pôde ser instalado, por isso os scripts que o carregam falham',
        nl: 'De npm-module "%s" uit de instantie-instellingen kon niet worden geïnstalleerd, dus scripts die hem laden mislukken',
        fr: 'Le module npm "%s" des paramètres de l\'instance n\'a pas pu être installé, donc les scripts qui le chargent échouent',
        it: 'Il modulo npm "%s" delle impostazioni dell\'istanza non è stato installato, quindi gli script che lo caricano falliscono',
        es: 'El módulo npm "%s" de la configuración de la instancia no se pudo instalar, por lo que fallan los scripts que lo cargan',
        pl: 'Modułu npm "%s" z ustawień instancji nie udało się zainstalować, więc skrypty, które go wczytują, nie działają',
        uk: 'npm-модуль "%s" з налаштувань екземпляра не вдалося встановити, тому скрипти, які його завантажують, не працюють',
        'zh-cn': '无法安装实例设置中的 npm 模块"%s"，因此加载它的脚本会出错',
    },
    mirrorTitle: {
        en: 'Mirror directories that do not work',
        de: 'Spiegelverzeichnisse, die nicht funktionieren',
        ru: 'Каталоги зеркалирования, которые не работают',
        pt: 'Diretórios de espelhamento que não funcionam',
        nl: 'Spiegelmappen die niet werken',
        fr: 'Répertoires miroirs qui ne fonctionnent pas',
        it: 'Cartelle di mirroring che non funzionano',
        es: 'Directorios espejo que no funcionan',
        pl: 'Katalogi lustrzane, które nie działają',
        uk: 'Каталоги дзеркалювання, які не працюють',
        'zh-cn': '无法工作的镜像目录',
    },
    mirrorForbidden: {
        en: 'The scripts are not mirrored to "%s", because it is a directory of ioBroker itself',
        de: 'Die Skripte werden nicht nach "%s" gespiegelt, weil es ein Verzeichnis von ioBroker selbst ist',
        ru: 'Скрипты не зеркалируются в "%s", потому что это каталог самого ioBroker',
        pt: 'Os scripts não são espelhados para "%s", porque é um diretório do próprio ioBroker',
        nl: 'De scripts worden niet naar "%s" gespiegeld, omdat het een map van ioBroker zelf is',
        fr: 'Les scripts ne sont pas copiés en miroir vers "%s", car c\'est un répertoire d\'ioBroker lui-même',
        it: 'Gli script non vengono replicati in "%s", perché è una cartella di ioBroker stesso',
        es: 'Los scripts no se reflejan en "%s", porque es un directorio del propio ioBroker',
        pl: 'Skrypty nie są kopiowane lustrzanie do "%s", ponieważ jest to katalog samego ioBrokera',
        uk: 'Скрипти не дзеркалюються в "%s", бо це каталог самого ioBroker',
        'zh-cn': '脚本不会镜像到"%s"，因为它是 ioBroker 自身的目录',
    },
    mirrorCreate: {
        en: 'The mirror directory "%s" cannot be created, so the scripts are not mirrored',
        de: 'Das Spiegelverzeichnis "%s" kann nicht angelegt werden, daher werden die Skripte nicht gespiegelt',
        ru: 'Не удаётся создать каталог зеркалирования "%s", поэтому скрипты не зеркалируются',
        pt: 'O diretório de espelhamento "%s" não pode ser criado, por isso os scripts não são espelhados',
        nl: 'De spiegelmap "%s" kan niet worden aangemaakt, dus de scripts worden niet gespiegeld',
        fr: 'Le répertoire miroir "%s" ne peut pas être créé, donc les scripts ne sont pas copiés en miroir',
        it: 'La cartella di mirroring "%s" non può essere creata, quindi gli script non vengono replicati',
        es: 'No se puede crear el directorio espejo "%s", por lo que los scripts no se reflejan',
        pl: 'Nie można utworzyć katalogu lustrzanego "%s", więc skrypty nie są kopiowane lustrzanie',
        uk: 'Не вдається створити каталог дзеркалювання "%s", тому скрипти не дзеркалюються',
        'zh-cn': '无法创建镜像目录"%s"，因此脚本不会被镜像',
    },
    mirrorAccess: {
        en: 'The mirror directory "%s" cannot be reached, so the scripts are not mirrored',
        de: 'Das Spiegelverzeichnis "%s" ist nicht erreichbar, daher werden die Skripte nicht gespiegelt',
        ru: 'Каталог зеркалирования "%s" недоступен, поэтому скрипты не зеркалируются',
        pt: 'O diretório de espelhamento "%s" não está acessível, por isso os scripts não são espelhados',
        nl: 'De spiegelmap "%s" is niet bereikbaar, dus de scripts worden niet gespiegeld',
        fr: 'Le répertoire miroir "%s" n\'est pas accessible, donc les scripts ne sont pas copiés en miroir',
        it: 'La cartella di mirroring "%s" non è accessibile, quindi gli script non vengono replicati',
        es: 'El directorio espejo "%s" no es accesible, por lo que los scripts no se reflejan',
        pl: 'Katalog lustrzany "%s" jest niedostępny, więc skrypty nie są kopiowane lustrzanie',
        uk: 'Каталог дзеркалювання "%s" недоступний, тому скрипти не дзеркалюються',
        'zh-cn': '镜像目录"%s"无法访问，因此脚本不会被镜像',
    },
    mirrorWatch: {
        en: 'Changes in "%s" are not taken over into the scripts, because the folder cannot be watched',
        de: 'Änderungen in "%s" werden nicht in die Skripte übernommen, weil der Ordner nicht überwacht werden kann',
        ru: 'Изменения в "%s" не переносятся в скрипты, потому что папку невозможно отслеживать',
        pt: 'As alterações em "%s" não são aplicadas aos scripts, porque a pasta não pode ser monitorada',
        nl: 'Wijzigingen in "%s" worden niet in de scripts overgenomen, omdat de map niet kan worden bewaakt',
        fr: 'Les modifications dans "%s" ne sont pas reprises dans les scripts, car le dossier ne peut pas être surveillé',
        it: 'Le modifiche in "%s" non vengono riportate negli script, perché la cartella non può essere monitorata',
        es: 'Los cambios en "%s" no se aplican a los scripts, porque la carpeta no se puede vigilar',
        pl: 'Zmiany w "%s" nie są przenoszone do skryptów, ponieważ folderu nie można obserwować',
        uk: 'Зміни в "%s" не переносяться в скрипти, бо папку неможливо відстежувати',
        'zh-cn': '"%s"中的更改不会同步到脚本，因为无法监视该文件夹',
    },
    nanDelayTitle: {
        en: 'Blockly scripts that do not wait',
        de: 'Blockly-Skripte, die nicht warten',
        ru: 'Скрипты Blockly, которые не ждут',
        pt: 'Scripts Blockly que não esperam',
        nl: 'Blockly-scripts die niet wachten',
        fr: "Scripts Blockly qui n'attendent pas",
        it: 'Script Blockly che non attendono',
        es: 'Scripts Blockly que no esperan',
        pl: 'Skrypty Blockly, które nie czekają',
        uk: 'Скрипти Blockly, які не чекають',
        'zh-cn': '不会等待的 Blockly 脚本',
    },
    nanDelay: {
        en: 'A pause or delay in the script "%s" is "NaN" ms, so it does not wait. Open the script in the editor and save it again',
        de: 'Eine Pause oder Verzögerung im Skript "%s" ist "NaN" ms lang, daher wartet es nicht. Das Skript im Editor öffnen und erneut speichern',
        ru: 'Пауза или задержка в скрипте "%s" равна "NaN" мс, поэтому он не ждёт. Откройте скрипт в редакторе и сохраните его снова',
        pt: 'Uma pausa ou atraso no script "%s" é de "NaN" ms, por isso ele não espera. Abra o script no editor e salve-o novamente',
        nl: 'Een pauze of vertraging in het script "%s" is "NaN" ms, dus het wacht niet. Open het script in de editor en sla het opnieuw op',
        fr: 'Une pause ou un délai du script "%s" vaut "NaN" ms, donc il n\'attend pas. Ouvrez le script dans l\'éditeur et enregistrez-le à nouveau',
        it: 'Una pausa o un ritardo nello script "%s" è di "NaN" ms, quindi non attende. Apri lo script nell\'editor e salvalo di nuovo',
        es: 'Una pausa o un retardo del script "%s" es de "NaN" ms, por lo que no espera. Abre el script en el editor y guárdalo de nuevo',
        pl: 'Pauza lub opóźnienie w skrypcie "%s" wynosi "NaN" ms, więc skrypt nie czeka. Otwórz skrypt w edytorze i zapisz go ponownie',
        uk: 'Пауза або затримка в скрипті "%s" дорівнює "NaN" мс, тому він не чекає. Відкрийте скрипт у редакторі та збережіть його знову',
        'zh-cn': '脚本"%s"中的暂停或延迟为"NaN"毫秒，因此不会等待。请在编辑器中打开该脚本并重新保存',
    },
    deprecatedTitle: {
        en: 'Scripts that use outdated functions',
        de: 'Skripte, die veraltete Funktionen nutzen',
        ru: 'Скрипты, использующие устаревшие функции',
        pt: 'Scripts que usam funções obsoletas',
        nl: 'Scripts die verouderde functies gebruiken',
        fr: 'Scripts qui utilisent des fonctions obsolètes',
        it: 'Script che usano funzioni obsolete',
        es: 'Scripts que usan funciones obsoletas',
        pl: 'Skrypty używające przestarzałych funkcji',
        uk: 'Скрипти, які використовують застарілі функції',
        'zh-cn': '使用过时函数的脚本',
    },
    deprecated: {
        en: 'The script "%s" uses outdated functions',
        de: 'Das Skript "%s" nutzt veraltete Funktionen',
        ru: 'Скрипт "%s" использует устаревшие функции',
        pt: 'O script "%s" usa funções obsoletas',
        nl: 'Het script "%s" gebruikt verouderde functies',
        fr: 'Le script "%s" utilise des fonctions obsolètes',
        it: 'Lo script "%s" usa funzioni obsolete',
        es: 'El script "%s" usa funciones obsoletas',
        pl: 'Skrypt "%s" używa przestarzałych funkcji',
        uk: 'Скрипт "%s" використовує застарілі функції',
        'zh-cn': '脚本"%s"使用了过时的函数',
    },
    plainSecretTitle: {
        en: 'Scripts with passwords or keys in plain text',
        de: 'Skripte mit Passwörtern oder Schlüsseln im Klartext',
        ru: 'Скрипты с паролями или ключами в открытом виде',
        pt: 'Scripts com senhas ou chaves em texto simples',
        nl: 'Scripts met wachtwoorden of sleutels in leesbare tekst',
        fr: 'Scripts avec des mots de passe ou des clés en clair',
        it: 'Script con password o chiavi in chiaro',
        es: 'Scripts con contraseñas o claves en texto plano',
        pl: 'Skrypty z hasłami lub kluczami zapisanymi jawnym tekstem',
        uk: 'Скрипти з паролями або ключами у відкритому вигляді',
        'zh-cn': '包含明文密码或密钥的脚本',
    },
    plainSecret: {
        en: 'The script "%s" seems to contain a password, token or key in plain text, which is also in every backup. Store it in the credentials of the system settings and read it with SECRETS. Lines',
        de: 'Das Skript "%s" enthält anscheinend ein Passwort, einen Token oder einen Schlüssel im Klartext, auch in jedem Backup. Besser in den Zugangsdaten der Systemeinstellungen speichern und mit SECRETS lesen. Zeilen',
        ru: 'Скрипт "%s", похоже, содержит пароль, токен или ключ в открытом виде, он попадает и в каждую резервную копию. Сохраните его в учётных данных системных настроек и читайте через SECRETS. Строки',
        pt: 'O script "%s" parece conter uma senha, um token ou uma chave em texto simples, que também está em cada backup. Guarde-o nas credenciais das configurações do sistema e leia-o com SECRETS. Linhas',
        nl: 'Het script "%s" lijkt een wachtwoord, token of sleutel in leesbare tekst te bevatten, die ook in elke back-up staat. Sla die op bij de inloggegevens in de systeeminstellingen en lees die met SECRETS. Regels',
        fr: 'Le script "%s" semble contenir un mot de passe, un jeton ou une clé en clair, également présent dans chaque sauvegarde. Enregistrez-le dans les identifiants des paramètres système et lisez-le avec SECRETS. Lignes',
        it: 'Lo script "%s" sembra contenere una password, un token o una chiave in chiaro, presente anche in ogni backup. Salvala nelle credenziali delle impostazioni di sistema e leggila con SECRETS. Righe',
        es: 'El script "%s" parece contener una contraseña, un token o una clave en texto plano, que también está en cada copia de seguridad. Guárdala en las credenciales de la configuración del sistema y léela con SECRETS. Líneas',
        pl: 'Skrypt "%s" prawdopodobnie zawiera hasło, token lub klucz zapisany jawnym tekstem, który trafia też do każdej kopii zapasowej. Zapisz go w danych uwierzytelniających w ustawieniach systemu i odczytuj przez SECRETS. Wiersze',
        uk: 'Скрипт "%s", схоже, містить пароль, токен або ключ у відкритому вигляді, він потрапляє і в кожну резервну копію. Збережіть його в облікових даних системних налаштувань і читайте через SECRETS. Рядки',
        'zh-cn':
            '脚本"%s"似乎包含明文的密码、令牌或密钥，每个备份中也会有。请将其保存到系统设置的凭据中，并通过 SECRETS 读取。行',
    },
    plainSecretHidden: {
        en: 'The Blockly script "%s" seems to still contain a password, token or key in plain text below a block that was plugged in over it, also in every backup. Pull that block out, clear the text below it, plug the block in again and save',
        de: 'Das Blockly-Skript "%s" enthält anscheinend noch ein Passwort, einen Token oder einen Schlüssel im Klartext unter einem darüber eingesteckten Block, auch in jedem Backup. Diesen Block herausziehen, den Text darunter leeren, den Block wieder einstecken und speichern',
        ru: 'Скрипт Blockly "%s", похоже, всё ещё содержит пароль, токен или ключ в открытом виде под вставленным поверх блоком, он попадает и в каждую резервную копию. Вытащите этот блок, очистите текст под ним, вставьте блок обратно и сохраните',
        pt: 'O script Blockly "%s" parece ainda conter uma senha, um token ou uma chave em texto simples por baixo de um bloco encaixado por cima, também em cada backup. Retire esse bloco, apague o texto por baixo, encaixe o bloco novamente e salve',
        nl: 'Het Blockly-script "%s" lijkt nog een wachtwoord, token of sleutel in leesbare tekst te bevatten onder een blok dat eroverheen is geplaatst, ook in elke back-up. Haal dat blok eruit, wis de tekst eronder, plaats het blok terug en sla op',
        fr: 'Le script Blockly "%s" semble encore contenir un mot de passe, un jeton ou une clé en clair sous un bloc inséré par-dessus, également dans chaque sauvegarde. Retirez ce bloc, effacez le texte en dessous, remettez le bloc et enregistrez',
        it: 'Lo script Blockly "%s" sembra contenere ancora una password, un token o una chiave in chiaro sotto un blocco inserito sopra, anche in ogni backup. Estrai quel blocco, cancella il testo sottostante, reinserisci il blocco e salva',
        es: 'El script Blockly "%s" parece contener todavía una contraseña, un token o una clave en texto plano debajo de un bloque encajado encima, también en cada copia de seguridad. Saca ese bloque, borra el texto de debajo, vuelve a encajar el bloque y guarda',
        pl: 'Skrypt Blockly "%s" prawdopodobnie nadal zawiera hasło, token lub klucz zapisany jawnym tekstem pod wstawionym na niego blokiem, także w każdej kopii zapasowej. Wyjmij ten blok, wyczyść tekst pod nim, wstaw blok ponownie i zapisz',
        uk: 'Скрипт Blockly "%s", схоже, досі містить пароль, токен або ключ у відкритому вигляді під вставленим поверх блоком, він потрапляє і в кожну резервну копію. Витягніть цей блок, очистіть текст під ним, вставте блок назад і збережіть',
        'zh-cn':
            'Blockly 脚本"%s"似乎仍在被其他积木覆盖的积木中包含明文的密码、令牌或密钥，每个备份中也会有。请拔出上面的积木，清空下面的文本，重新插入积木并保存',
    },
} satisfies Record<string, Texts>;

const SCRIPT_TEXTS: Record<ScriptProblemKind, Texts> = {
    limit: TEXTS.scriptLimit,
    syntax: TEXTS.scriptSyntax,
    compile: TEXTS.scriptCompile,
    start: TEXTS.scriptStart,
    waiting: TEXTS.scriptWaiting,
    paused: TEXTS.scriptPaused,
    other: TEXTS.scriptOther,
};

const MIRROR_TEXTS: Record<MirrorProblem['kind'], Texts> = {
    forbidden: TEXTS.mirrorForbidden,
    create: TEXTS.mirrorCreate,
    access: TEXTS.mirrorAccess,
    watch: TEXTS.mirrorWatch,
};

/** An error in one line and not too long */
function shorten(detail: string | undefined): string {
    const text = (detail || '').replace(/\s+/g, ' ').trim();
    return text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL - 1)}…` : text;
}

/**
 * A text in all languages, with the values filled in and the error appended
 *
 * @param texts the text with `%s` (and `%n`)
 * @param name what fills `%s`
 * @param detail the error, appended after a colon
 * @param count what fills `%n`
 */
function fill(texts: Texts, name: string, detail?: string, count?: number): Texts {
    const error = shorten(detail);
    const result = {} as Texts;
    for (const lang of LANGUAGES) {
        // in one pass: a name with "%n" or "$&" in it stays as it is
        let text = texts[lang].replace(/%[sn]/g, placeholder => (placeholder === '%s' ? name : String(count ?? '')));
        if (error) {
            text += `${lang === 'fr' ? ' : ' : lang === 'zh-cn' ? '：' : ': '}${error}`;
        }
        result[lang] = text;
    }
    return result;
}

/**
 * The link that opens a script in the editor, as `getStateUsages` gives it
 *
 * @param id the ID of the script
 * @param tab the admin tab of the editor
 */
export function scriptLink(id: string, tab = 'tab-javascript'): string {
    return `#${tab}/script/${encodeURIComponent(id)}`;
}

/**
 * The findings of the instance now: what concerns all scripts first, so that the limit of admin cuts off the
 * findings of single scripts, not those
 *
 * @param input what the instance knows
 */
export function healthFindings(input: HealthInput): HealthFinding[] {
    const tab = input.tab || 'tab-javascript';
    const findings: HealthFinding[] = [];

    const globalSyntaxError = !!input.globalScripts?.some(script => script.kind === 'syntax');
    for (const script of input.globalScripts || []) {
        findings.push({
            check: 'globalScriptError',
            severity: 'error',
            lens: 'running',
            subject: script.id,
            title: TEXTS.globalTitle,
            message: fill(
                script.kind === 'syntax' ? TEXTS.globalSyntax : TEXTS.globalCompile,
                script.name,
                script.detail,
            ),
            link: scriptLink(script.id, tab),
        });
    }

    for (const library of input.libraries || []) {
        // the settings of the instance: admin links there without a link
        findings.push({
            check: 'libraryInstallFailed',
            severity: 'error',
            lens: 'config',
            subject: library.name,
            title: TEXTS.libraryTitle,
            message: fill(TEXTS.library, library.name, library.detail),
        });
    }

    if (input.mirror) {
        findings.push({
            check: 'mirrorProblem',
            severity: 'warning',
            lens: 'config',
            subject: input.mirror.path,
            title: TEXTS.mirrorTitle,
            message: fill(MIRROR_TEXTS[input.mirror.kind], input.mirror.path, input.mirror.detail),
        });
    }

    for (const script of input.scripts) {
        const problem = script.problem;
        // the start of a loaded script failed; every other problem counts only while the script does not run
        if (!problem || (script.running && problem.kind !== 'start')) {
            continue;
        }
        // with a syntax error in a global script every script has one: that one is reported above
        if (globalSyntaxError && problem.kind === 'syntax') {
            continue;
        }
        findings.push({
            check: 'scriptNotRunning',
            // a waiting or paused script still starts by itself, or it was configured not to start
            severity: problem.kind === 'waiting' || problem.kind === 'paused' ? 'warning' : 'error',
            lens: 'running',
            subject: script.id,
            title: TEXTS.scriptNotRunningTitle,
            message: fill(SCRIPT_TEXTS[problem.kind], script.name, problem.detail, problem.limit),
            link: scriptLink(script.id, tab),
        });
    }

    for (const script of input.scripts) {
        if (script.nanDelay) {
            findings.push({
                check: 'blocklyNaNDelay',
                severity: 'warning',
                lens: 'config',
                subject: script.id,
                title: TEXTS.nanDelayTitle,
                message: fill(TEXTS.nanDelay, script.name),
                link: scriptLink(script.id, tab),
            });
        }
    }

    for (const script of input.scripts) {
        const used = (script.deprecated || []).map(name => REPLACEMENTS[name] || `${name}()`);
        if (script.running && used.length) {
            findings.push({
                check: 'deprecatedApi',
                severity: 'info',
                lens: 'tidy',
                subject: script.id,
                title: TEXTS.deprecatedTitle,
                message: fill(TEXTS.deprecated, script.name, used.join(', ')),
                link: scriptLink(script.id, tab),
            });
        }
    }

    for (const script of input.plainSecrets || []) {
        // last, so that many of them do not cut off the others. The lines first: a covered block is reported when they are gone
        const lines = script.lines.slice(0, MAX_LINES).join(', ') + (script.lines.length > MAX_LINES ? ', …' : '');
        findings.push({
            check: 'plainSecret',
            severity: 'info',
            lens: 'security',
            subject: script.id,
            title: TEXTS.plainSecretTitle,
            message: fill(lines ? TEXTS.plainSecret : TEXTS.plainSecretHidden, script.name, lines),
            link: scriptLink(script.id, tab),
        });
    }

    return findings.slice(0, MAX_HEALTH_FINDINGS);
}
