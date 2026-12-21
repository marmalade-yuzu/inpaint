// CI only. Stand in for both desktop helpers on a machine with no accounts.
using System;
using System.IO;
using System.Web.Script.Serialization;

class Helper {
    static void Send(object value) {
        Console.WriteLine(new JavaScriptSerializer().Serialize(value));
    }

    static void Main(string[] args) {
        string home = Environment.GetEnvironmentVariable("USERPROFILE");
        bool legacy = File.Exists(Path.Combine(home, "legacy-agy.flag"));
        if (args[0] == "app-server") {
            for (string line; (line = Console.ReadLine()) != null;) {
                if (line.Contains("\"initialize\""))
                    Send(new { id = 1, result = new {} });
                if (line.Contains("\"account/read\""))
                    Send(new { id = 2, result = new { account = new { type = "chatgpt" } } });
                if (line.Contains("\"thread/start\""))
                    Send(new { id = 3, result = new { thread = new { id = "thread" } } });
                if (line.Contains("\"turn/start\"")) {
                    string folder = Path.Combine(home, ".codex", "generated_images");
                    Directory.CreateDirectory(folder);
                    string path = Path.Combine(folder, "desktop.png");
                    File.Copy("photo.png", path, true);
                    var item = new { type = "imageGeneration", savedPath = path };
                    Send(new { method = "item/completed", @params = new { threadId = "thread", item } });
                }
            }
        } else if (args[0] == "--help") {
            Console.Error.WriteLine("-p --mode --print-timeout --sandbox --settings --output-format --disable-slash-commands");
            Console.Error.WriteLine(legacy ? "  models   List available models" : "--no-server\n  usage   Show account quota usage");
        } else if (legacy && args[0] == "models") {
            Console.WriteLine("example-model\tExample Model");
        } else if (!legacy && args[0] == "usage" && args[1] == "--json") {
            Send(new { status = "SUCCESS", command = new { name = "usage" } });
        } else if (args[0] == (legacy ? "--sandbox" : "--no-server") && Array.IndexOf(args, "-p") >= 0) {
            string id = Guid.NewGuid().ToString();
            string folder = Path.Combine(home, ".gemini", "antigravity-cli", "brain", id);
            Directory.CreateDirectory(folder);
            string path = Path.Combine(folder, "desktop.png");
            File.Copy("photo.png", path);
            Send(new { @event = "init", conversation_id = id });
            Send(new { @event = "result", result = new { conversation_id = id, status = "SUCCESS", response = path } });
        } else {
            Environment.Exit(1);
        }
    }
}
