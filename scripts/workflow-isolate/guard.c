/* The ELF loader runs this after exec (which resets dumpability), before Node
 * opens libuv descriptors or reads a byte of tenant data. */
#include <dirent.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/prctl.h>
#include <unistd.h>

extern char **environ;

__attribute__((constructor)) static void attest_entry(void) {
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
    if (prctl(PR_SET_DUMPABLE, 0L) || prctl(PR_GET_DUMPABLE) != 0) _exit(126);
    if (dprintf(3, "{\"kind\":\"isolation\",\"pid\":%ld,\"uid\":%ld,"
                   "\"extraFds\":%u,\"envCount\":%u,\"dumpable\":0}\n",
                (long)getpid(), (long)geteuid(), extra, variables) < 0)
        _exit(126);
    if (extra || variables) _exit(126);
}
