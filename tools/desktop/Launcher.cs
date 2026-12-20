using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;
class Launcher {
    [STAThread]
    static int Main(string[] args) {
        var root = AppDomain.CurrentDomain.BaseDirectory;
        try {
            var check = args.Length == 1 && args[0] == "--check";
            var start = new ProcessStartInfo(Path.Combine(root, @"runtime\pythonw.exe"),
                @"-E -s -B tools\desktop\desktop.py" + (check ? " --check" : ""));
            start.WorkingDirectory = root;
            start.UseShellExecute = false;
            start.CreateNoWindow = true;
            start.EnvironmentVariables["PYTHONDONTWRITEBYTECODE"] = "1";
            using (var process = Process.Start(start)) {
                process.WaitForExit();
                if (!check && process.ExitCode != 0) MessageBox.Show("Check the local startup.log file in " + root, "Fantasy Smash");
                return process.ExitCode;
            }
        } catch (Exception ex) {
            MessageBox.Show(ex.Message, "Fantasy Smash");
            return 1;
        }
    }
}
