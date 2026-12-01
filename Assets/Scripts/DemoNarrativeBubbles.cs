using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

public partial class DemoBootstrap
{
    sealed class NarrativeBubble { public string key, text; public bool milestone; }
    readonly List<NarrativeBubble> narrativeBubbles = new List<NarrativeBubble>();
    GameObject narrativeBubbleObject;
    float narrativeIdleUntil, narrativeLastShown = -999f, narrativeNextCheck;

    public void QueueGuideBubble(string id) { QueueNarrativeBubble(id, false); }
    public void QueueMilestoneBubble(string id) { QueueNarrativeBubble(id, true); }
    void QueueNarrativeBubble(string id, bool milestone)
    {
        string text;
        var source = milestone ? MilestoneBubbleSpecs : GuideBubbleTexts;
        string key = "nar_" + id;
        if (!source.TryGetValue(id, out text) || storySeen.Contains(key)) return;
        foreach (var item in narrativeBubbles) if (item.key == key) return;
        var bubble = new NarrativeBubble { key = key, text = text, milestone = milestone };
        if (milestone) { int firstGuide = narrativeBubbles.FindIndex(b => !b.milestone); if (firstGuide >= 0) narrativeBubbles.Insert(firstGuide, bubble); else narrativeBubbles.Add(bubble); }
        else narrativeBubbles.Add(bubble);
    }
    void ClearNarrativeBubbles()
    {
        narrativeBubbles.Clear();
        if (narrativeBubbleObject) Destroy(narrativeBubbleObject);
        narrativeBubbleObject = null;
        narrativeLastShown = -999f;
    }
    void TickNarrativeBubbles()
    {
        if (!root || !saveReady) return;
        bool gesture = pressing || dragging || lineInsertActive || Input.touchCount > 0 || Input.GetMouseButton(0);
        if (gesture) narrativeIdleUntil = Time.unscaledTime + 2f;
        bool visible = pageRoot == null && sceneryViewer == null && metroMapPageRoot == null && activePanel == null && storyCard == null;
        if (Time.unscaledTime >= narrativeNextCheck)
        {
            narrativeNextCheck = Time.unscaledTime + 1.5f;
            if (!tutorialSkipped) {
                if (lines.Count == 0) QueueGuideBubble("G-01");
                if (lines.Count > 0) QueueGuideBubble("G-02");
                foreach (var line in lines) {
                    if (LinePeakLoadRatio(line) >= 0.78f) QueueGuideBubble("G-03");
                    if (line.st.Count >= 4) QueueGuideBubble("G-06");
                    if (line.st.Count >= 4 && line.st[0] == line.st[line.st.Count - 1]) QueueGuideBubble("G-07");
                }
                foreach (var station in stations) if (station.built && !station.closed && station.facLevel == 0 && coins >= FacilityUpgradeCost(0)) { QueueGuideBubble("G-04"); break; }
                if (rp >= 15f) QueueGuideBubble("G-05");
            }
            if (lines.Count > 0) QueueMilestoneBubble("M-01");
            if (macauUnlocked) QueueMilestoneBubble("M-02");
            if (guangdongUnlocked) QueueMilestoneBubble("M-03");
            foreach (var station in stations) if (station.portal && station.built && !station.closed && StationLineCount(stations.IndexOf(station)) > 0) { QueueMilestoneBubble("M-04"); break; }
            if (CrossBayCorridorActive(0)) QueueMilestoneBubble("M-05");
            if (CrossBayCorridorActive(1)) QueueMilestoneBubble("M-06");
            if (CrossBayCorridorActive(2)) QueueMilestoneBubble("M-07");
            if (CrossBaySynergyLinkCount() >= 3) QueueMilestoneBubble("M-08");
            if (DailyConnectedCount() >= 28) QueueMilestoneBubble("M-09");
        }
        for (int i = narrativeBubbles.Count - 1; i >= 0; i--)
        {
            var bubble = narrativeBubbles[i];
            if (!bubble.milestone && (tutorialSkipped || (bubble.key == "nar_G-01" && lines.Count > 0)))
                narrativeBubbles.RemoveAt(i);
        }
        if (!visible || gesture || Time.unscaledTime < narrativeIdleUntil || narrativeBubbleObject || narrativeBubbles.Count == 0) return;
        int index = narrativeBubbles.FindIndex(b => b.milestone || Time.unscaledTime - narrativeLastShown >= 25f);
        if (index < 0) return;
        var next = narrativeBubbles[index]; narrativeBubbles.RemoveAt(index);
        storySeen.Add(next.key); SaveGame();
        ShowNarrativeBubble(next);
    }
    void ShowNarrativeBubble(NarrativeBubble bubble)
    {
        GetSafeMarginsInRoot(out float left, out float right, out float top, out float bottom);
        float width = Mathf.Min(920f, RootW - left - right - 40f);
        float height = Mathf.Max(116f, MeasureTextHeight(bubble.text, 24, width - 48f) + 72f);
        var go = Rect("NarrativeBubble", root, left + (RootW - left - right - width) * 0.5f, bottom + 188f, width, height);
        narrativeBubbleObject = go;
        Rounded(go, new Color(0.99f, 0.97f, 0.92f, 0.97f)); SoftShadow(go);
        var label = Txt(go.transform, bubble.milestone ? "山海驿报 · 里程碑" : "站务员 · 旅行提示", 20, bubble.milestone ? Gold : Matcha, 24, height - 42, width - 48, 28, TextAnchor.MiddleLeft);
        label.raycastTarget = false;
        var body = Txt(go.transform, bubble.text, 24, Ink, 24, 14, width - 48, height - 58, TextAnchor.UpperLeft);
        body.raycastTarget = false;
        var button = go.AddComponent<Button>(); button.targetGraphic = go.GetComponent<Image>();
        button.onClick.AddListener(() => { if (go) Destroy(go); });
        narrativeLastShown = Time.unscaledTime;
        StartCoroutine(ExpireNarrativeBubble(go, bubble.milestone ? 6f : 5.2f));
    }
    IEnumerator ExpireNarrativeBubble(GameObject go, float seconds)
    {
        yield return new WaitForSecondsRealtime(seconds);
        if (go) Destroy(go);
        if (narrativeBubbleObject == go) narrativeBubbleObject = null;
    }
}
