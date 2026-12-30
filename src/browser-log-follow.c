#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <stdio.h>
#include <string.h>
#include <sys/inotify.h>
#include <sys/stat.h>
#include <unistd.h>

static int forward(int file) {
    char buffer[8192];
    for (;;) {
        ssize_t count = read(file, buffer, sizeof buffer);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) return count == 0 ? 0 : -1;
        for (ssize_t sent = 0; sent < count;) {
            ssize_t written = write(STDOUT_FILENO, buffer + sent, count - sent);
            if (written < 0 && errno == EINTR) continue;
            if (written <= 0) return -1;
            sent += written;
        }
    }
}

int main(int argc, char **argv) {
    int events = inotify_init();
    if (events < 0) return 1;
    if (argc == 2 && strcmp(argv[1], "--check") == 0) return 0;
    if (argc != 2) return 2;

    const char *path = argv[1];
    int file = open(path, O_RDONLY);
    if (file < 0 || lseek(file, 0, SEEK_END) < 0) return 1;
    struct stat opened;
    if (fstat(file, &opened) < 0) return 1;
    const unsigned mask = IN_MODIFY | IN_ATTRIB | IN_MOVE_SELF | IN_DELETE_SELF;
    int watch = inotify_add_watch(events, path, mask);
    if (watch < 0) return 1;

    struct pollfd ready = { .fd = events, .events = POLLIN };
    for (;;) {
        if (forward(file) < 0) return 1;
        struct stat current;
        if (stat(path, &current) == 0) {
            if (opened.st_dev != current.st_dev || opened.st_ino != current.st_ino) {
                int replacement = open(path, O_RDONLY);
                if (replacement >= 0) {
                    inotify_rm_watch(events, watch);
                    int next_watch = inotify_add_watch(events, path, mask);
                    if (next_watch < 0 || fstat(replacement, &opened) < 0) return 1;
                    close(file);
                    file = replacement;
                    watch = next_watch;
                    continue;
                }
            } else if (current.st_size < lseek(file, 0, SEEK_CUR)) {
                if (lseek(file, 0, SEEK_SET) < 0) return 1;
                continue;
            }
        }
        int result = poll(&ready, 1, 500);
        if (result < 0 && errno == EINTR) continue;
        if (result < 0 || (ready.revents & (POLLERR | POLLHUP | POLLNVAL))) return 1;
        if (result > 0) {
            char changes[4096];
            if (read(events, changes, sizeof changes) < 0 && errno != EINTR) return 1;
        }
    }
}
