start_window_helper() {
    guard_current && [ -r "$browser_log" ] && [ -x "$guard_dir/wr-window" ] || return 0
    if [ -n "$window_pid" ] && kill -0 "$window_pid" 2>/dev/null; then return 0; fi
    GOMAXPROCS=1 "$guard_dir/wr-window" </dev/null &
    window_pid=$!
}

stop_window_helper() {
    [ -n "$window_pid" ] || return 0
    # SIGTERM lets the helper restore the browser's original X11 properties.
    kill -TERM "$window_pid" 2>/dev/null || true
    wait "$window_pid" 2>/dev/null || true
    window_pid=
}

shelf_recycle_pid_start() {
    [ -r "/proc/$1/comm" ] || return 1
    IFS= read -r recycle_comm < "/proc/$1/comm" || return 1
    case "$recycle_comm" in mesquite*) ;; *) return 1 ;; esac
    tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null | grep -Fq 'browser' || return 1
    awk '{print $22}' "/proc/$1/stat" 2>/dev/null
}

recycle_browser_for_shelf() {
    browser_in_front && guard_current || return 0
    case "$1" in ''|*[!0-9]*) return 0 ;; esac
    recycle_start=$(shelf_recycle_pid_start "$1") || return 0
    [ -n "$recycle_start" ] || return 0
    if [ -n "$2" ] && [ "$(date +%s)" -ge "$2" ]; then return 0; fi
    recycle_app="$WEREAD_APP"
    if [ "$3" = resume ]; then recycle_app="${WEREAD_APP}%3Fwr_resume%3D1"; fi
    : > "$guard_dir/recycling" || return 0
    stop_window_helper
    echo "$(date) Shelf recycle: stopping browser pid $1"
    lipc-set-prop -s com.lab126.appmgrd stop "$BROWSER_APP" 2>/dev/null || true
    for wait_step in 1 2; do
        [ "$(shelf_recycle_pid_start "$1")" = "$recycle_start" ] || break
        sleep 1
    done
    if [ "$(shelf_recycle_pid_start "$1")" = "$recycle_start" ]; then
        kill -TERM "$1" 2>/dev/null || true
        sleep 1
    fi
    if [ "$(shelf_recycle_pid_start "$1")" = "$recycle_start" ]; then
        kill -KILL "$1" 2>/dev/null || true
        sleep 1
    fi
    if [ "$(shelf_recycle_pid_start "$1")" = "$recycle_start" ]; then
        echo "$(date) Shelf recycle: previous browser still present"
    else
        echo "$(date) Shelf recycle: previous browser released"
    fi
    start_window_helper
    if lipc-set-prop -s com.lab126.appmgrd start "$recycle_app"; then
        echo "$(date) Shelf recycle: requested fresh bookshelf"
    else
        sleep 1
        lipc-set-prop -s com.lab126.appmgrd start "$recycle_app" ||
            lipc-set-prop -s com.lab126.appmgrd start "$BROWSER_APP" || true
    fi
    rm -f "$guard_dir/recycling"
}

check_browser_memory_after_book() {
    browser_in_front && guard_current || return 0
    case "$1" in ''|*[!0-9]*) return 0 ;; esac
    case "$2" in ''|*[!0-9]*) return 0 ;; esac
    [ "${#2}" -le 10 ] || return 0
    memory_now=$(date +%s) || return 0
    case "$memory_now" in ''|*[!0-9]*) return 0 ;; esac
    [ "$memory_now" -lt "$2" ] && [ "$2" -le "$((memory_now + 3))" ] || return 0
    shelf_recycle_pid_start "$1" >/dev/null || return 0

    browser_rss=$(awk '/^VmRSS:/ {print $2; exit}' "/proc/$1/status" 2>/dev/null)
    set -- "$1" "$2" "$browser_rss" $(awk '
        /^MemFree:/ { free = $2 }
        /^MemAvailable:/ { available = $2 }
        END { print (free ? free : 0), (available ? available : 0) }
    ' /proc/meminfo)
    case "$3:$4:$5" in
        ''|:*|*:|*::*|*[!0-9:]*) return 0 ;;
    esac

    # Older Kindle kernels lack MemAvailable, so use RSS with MemFree as well.
    if [ "$3" -ge 53248 ] || { [ "$3" -ge 40960 ] && [ "$4" -lt 16384 ]; } ||
        { [ "$5" -gt 0 ] && [ "$5" -lt 28672 ]; }; then
        echo "$(date) Shelf memory: recycle pid $1 rss=$3 KiB free=$4 KiB available=$5 KiB"
        recycle_browser_for_shelf "$1" "$2"
    else
        echo "$(date) Shelf memory: keep pid $1 rss=$3 KiB free=$4 KiB available=$5 KiB"
    fi
}

read_browser_log() {
    last_memory_note=-20
    while IFS= read -r line; do
        guard_current || break
        case "$line" in
            *mesquite\[*\]*\[WRBEAUTY\]\ ultraCollect\ [0-9]*\ lines,\ *)
                sample=${line##*ultraCollect }
                sample=${sample%:}
                echo "Chapter layout: $sample"
                continue
                ;;
            *mesquite\[*\]*\[WRBEAUTY\]\ recycle-reader-now\ *)
                event_pid=${line#*mesquite\[}
                event_pid=${event_pid%%\]*}
                deadline=${line##*recycle-reader-now }
                deadline=${deadline%:}
                case "$deadline" in ''|*[!0-9]*) continue ;; esac
                [ "${#deadline}" -le 10 ] || continue
                request_time=$(date +%s) || continue
                [ "$request_time" -lt "$deadline" ] && [ "$deadline" -le "$((request_time + 4))" ] || continue
                recycle_browser_for_shelf "$event_pid" "$deadline" resume
                continue
                ;;
            *mesquite\[*\]*\[WRBEAUTY\]\ inspect-browser-at-shelf\ *)
                event_pid=${line#*mesquite\[}
                event_pid=${event_pid%%\]*}
                deadline=${line##*inspect-browser-at-shelf }
                deadline=${deadline%:}
                check_browser_memory_after_book "$event_pid" "$deadline"
                continue
                ;;
            *mesquite\[*\]*onSystemMemoryLow*)
                if read -r uptime rest </proc/uptime; then
                    now=${uptime%%.*}
                    if [ "$((now - last_memory_note))" -ge 20 ]; then
                        last_memory_note=$now
                        awk -v uptime="$now" '
                            /^MemFree:/ { free=$2 }
                            /^Cached:/ { cached=$2 }
                            /^AnonPages:/ { anon=$2 }
                            END { printf "Browser memory warning: uptime=%ss free=%sKiB cached=%sKiB anon=%sKiB\n", uptime, free, cached, anon }
                        ' /proc/meminfo
                    fi
                fi
                continue
                ;;
            *Killed\ process\ *\(mesquite\)*)
                echo "Browser OOM: $line"
                continue
                ;;
            *mesquite\[*\]*\[WRBEAUTY\]\ page-turn\ *)
                sample=${line##*page-turn }
                sample=${sample%:}
                case "$sample" in
                    samples=*\ render-ms=*\ fit-ms=*\ footer-ms=*\ max-script-ms=*)
                        echo "Page turn: $sample" ;;
                esac
                continue
                ;;
            *mesquite\[*\]*\[WRBEAUTY\]\ view983\ *)
                start_window_helper
                continue
                ;;
            *mesquite\[*\]*com.lab126.browser:wrbeauty::\[WRBEAUTY\]\ native-screen-refresh\ *)
                refresh_pid=${line#*mesquite[}
                refresh_pid=${refresh_pid%%\]*}
                refresh_expires=${line##*native-screen-refresh }
                refresh_expires=${refresh_expires%:}
                case "$refresh_pid" in ''|*[!0-9]*) continue ;; esac
                case "$refresh_expires" in ''|*[!0-9]*) continue ;; esac
                [ "${#refresh_expires}" -le 10 ] || continue
                refresh_now=$(date +%s) || continue
                [ "$refresh_now" -lt "$refresh_expires" ] && [ "$refresh_expires" -le "$((refresh_now + 3))" ] || continue
                browser_in_front && shelf_recycle_pid_start "$refresh_pid" >/dev/null || continue
                if [ -n "$refresh_tool" ] && "$refresh_tool" -q -s -f -W GC16 -w; then
                    echo "Screen refresh: FBInk full update"
                else
                    echo "Screen refresh: native update unavailable"
                fi
                continue
                ;;
            *mesquite\[*\]*\[WRBEAUTY\]\ frontlight-adjust\ *) ;;
            *) continue ;;
        esac
        action=${line##*frontlight-adjust }
        action=${action%:}
        case "$action" in
            up|down|[0-9]|1[0-9]|2[0-4]) ;;
            *) continue ;;
        esac
        browser_in_front || continue

        case "$action" in
            up|down)
                level=$(lipc-get-prop com.lab126.powerd flIntensity 2>/dev/null) || {
                    echo "Frontlight: could not read current level"
                    continue
                }
                case "$level" in
                    [0-9]|1[0-9]|2[0-4]) ;;
                    *) echo "Frontlight: invalid current level"; continue ;;
                esac
                if [ "$action" = up ]; then
                    if [ "$level" -lt 24 ]; then level=$((level + 1)); fi
                elif [ "$level" -gt 0 ]; then
                    level=$((level - 1))
                fi
                ;;
            *) level=$action ;;
        esac
        if lipc-set-prop -i com.lab126.powerd flIntensity "$level"; then
            echo "Frontlight: applied $level"
        else
            echo "Frontlight: failed setting level $level"
        fi
    done <"$fifo"
}

frontlight_watch() {
    window_pid=
    tail_pid=
    browser_log=/var/log/messages
    fifo="$guard_dir/frontlight"
    stop_log_tail() {
        [ -n "$tail_pid" ] || return 0
        kill "$tail_pid" 2>/dev/null || true
        wait "$tail_pid" 2>/dev/null || true
        tail_pid=
    }
    cleanup_frontlight() {
        stop_window_helper
        stop_log_tail
        rm -f "$fifo" "$guard_dir/recycling" "$guard_dir/wr-window" "$guard_dir/fbink" "$guard_dir/wr-log-follow"
    }
    trap cleanup_frontlight EXIT
    trap 'exit 0' TERM INT

    if ! { cp "$WR_DIR/wr-window" "$guard_dir/wr-window" &&
        chmod 700 "$guard_dir/wr-window"; }; then
        rm -f "$guard_dir/wr-window"
        echo "Window helper unavailable"
    fi
    # Refresh the current framebuffer without the Legado stock-screen restore.
    refresh_tool=$(command -v fbink 2>/dev/null) || refresh_tool=
    if [ -z "$refresh_tool" ] && [ -r /mnt/us/extensions/MRInstaller/bin/PW2/fbink ]; then
        if cp /mnt/us/extensions/MRInstaller/bin/PW2/fbink "$guard_dir/fbink" &&
            chmod 700 "$guard_dir/fbink"; then
            refresh_tool="$guard_dir/fbink"
        else
            rm -f "$guard_dir/fbink"
        fi
    fi
    log_follower="$guard_dir/wr-log-follow"
    if [ -r "$WR_DIR/wr-log-follow" ]; then
        if ! { cp "$WR_DIR/wr-log-follow" "$log_follower" &&
            chmod 700 "$log_follower" && "$log_follower" --check; }; then
            rm -f "$log_follower"
        fi
    fi
    mkfifo "$fifo" || exit 1
    set -- -f
    if tail --help 2>&1 | grep -q -- '-F'; then set -- -F; fi
    if tail -s 0.2 -n 0 /dev/null >/dev/null 2>&1; then set -- "$@" -s 0.2; fi

    while guard_current; do
        if [ ! -r "$browser_log" ]; then
            echo "Waiting for browser log: $browser_log"
            while [ ! -r "$browser_log" ] && guard_current; do sleep 1; done
            guard_current || break
        fi
        start_window_helper
        if [ -x "$log_follower" ]; then
            "$log_follower" "$browser_log" >"$fifo" 2>/dev/null &
            echo "Frontlight listener started (inotify)"
        else
            tail -n 0 "$@" "$browser_log" >"$fifo" 2>/dev/null &
            echo "Frontlight listener started ($*)"
        fi
        tail_pid=$!
        read_browser_log
        stop_log_tail
        guard_current || break
        rm -f "$log_follower"
        echo "Browser log listener interrupted, retrying"
        sleep 1
    done
}
