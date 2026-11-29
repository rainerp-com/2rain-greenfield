/* The ELF loader runs this after exec (which resets dumpability), before Node
 * opens libuv descriptors or reads a byte of tenant data. */
#define _GNU_SOURCE
#include <dirent.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/prctl.h>
#include <sys/stat.h>
#include <unistd.h>

extern char **environ;

__attribute__((constructor)) static void attest_entry(void) {
    /* Runners and service managers can pass non-CLOEXEC descriptors through
     * libuv spawn. Cut them off before the Node runtime or guest starts. */
    if (close_range(4, ~0U, 0)) _exit(126);
    DIR *dir = opendir("/proc/self/fd");
    if (!dir) _exit(126);
    unsigned extra = 0, variables = 0;
    struct dirent *entry;
    while ((entry = readdir(dir))) {
        char *end;
        long fd = strtol(entry->d_name, &end, 10);
        if (!*end && fd > 3 && fd != dirfd(dir)) extra++;
    }
    closedir(dir);
    while (environ[variables]) variables++;
    struct stat pid_ns;
    if (stat("/proc/self/ns/pid", &pid_ns) ||
        prctl(PR_SET_DUMPABLE, 0L, 0L, 0L, 0L) ||
        prctl(PR_GET_DUMPABLE, 0L, 0L, 0L, 0L) != 0) _exit(126);
    if (dprintf(3, "{\"kind\":\"isolation\",\"pid\":%ld,\"uid\":%ld,"
                   "\"pidNamespace\":%lu,\"extraFds\":%u,\"envCount\":%u,\"dumpable\":0}\n",
                (long)getpid(), (long)geteuid(), (unsigned long)pid_ns.st_ino, extra, variables) < 0)
        _exit(126);
    if (extra || variables) _exit(126);
}
