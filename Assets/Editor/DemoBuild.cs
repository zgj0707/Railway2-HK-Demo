
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEditor.Build.Reporting;
using UnityEngine;
using System.IO;

public class DemoBuild
{
    [MenuItem("Demo/Build WebGL")]
    public static void BuildWebGL()
    {
        Directory.CreateDirectory("Assets/Scenes");
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        var go = new GameObject("Bootstrap");
        go.AddComponent<DemoBootstrap>();
        var scenePath = "Assets/Scenes/Main.unity";
        EditorSceneManager.SaveScene(scene, scenePath);
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(scenePath, true) };

        PlayerSettings.companyName = "山海铁道社";
        PlayerSettings.productName = "山海铁道志";
        PlayerSettings.defaultScreenWidth = 1080;
        PlayerSettings.defaultScreenHeight = 1920;
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
        PlayerSettings.WebGL.decompressionFallback = true;
        PlayerSettings.WebGL.dataCaching = false;
        PlayerSettings.WebGL.template = "APPLICATION:Default";
        PlayerSettings.runInBackground = true;

        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = new[] { scenePath },
            locationPathName = "Build/WebGL",
            target = BuildTarget.WebGL,
            options = BuildOptions.None
        });
        Debug.Log("BUILD RESULT " + report.summary.result + " size=" + report.summary.totalSize);
        if (report.summary.result != BuildResult.Succeeded) EditorApplication.Exit(1);

        var idx = "Build/WebGL/index.html";
        var tpl = "Assets/Editor/WebGLTemplate.html";
        if (File.Exists(tpl))
        {
            File.Copy(tpl, idx, true);
            Debug.Log("INDEX TEMPLATE APPLIED");
        }

        // Unity 6.6.8f1 的 prejs/IdbFs.js 会引用 emscripten 的 IDBFS，但构建时没有链接 libidbfs.js，
        // 运行时抛 "IDBFS is not defined"。这里在构建后把官方库实现注入 framework.js。
        try
        {
            var psi = new System.Diagnostics.ProcessStartInfo("python")
            {
                Arguments = "\"" + Path.GetFullPath("scripts/patch-idbfs.py") + "\"",
                WorkingDirectory = Directory.GetCurrentDirectory(),
                UseShellExecute = false,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                CreateNoWindow = true
            };
            using (var proc = System.Diagnostics.Process.Start(psi))
            {
                string stdout = proc.StandardOutput.ReadToEnd();
                string stderr = proc.StandardError.ReadToEnd();
                proc.WaitForExit();
                Debug.Log("[IDBFS PATCH] " + stdout.Trim() + " " + stderr.Trim());
                if (proc.ExitCode != 0) Debug.LogWarning("[IDBFS PATCH] exit " + proc.ExitCode);
            }
        }
        catch (System.Exception e) { Debug.LogWarning("[IDBFS PATCH] failed: " + e.Message); }
    }
}
