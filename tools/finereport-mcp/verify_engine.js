// Headless FineReport 11.0 WorkBook Deserialization Verifier
// Usage: java -cp "<fr11_cp>;<FR11 classpath>" jdk.nashorn.tools.Shell verify_engine.js -- <scratchWebInf> <cpt1> [cpt2 ...]
var FineRuntime = Java.type("com.fr.runtime.FineRuntime");
FineRuntime.start();

function esc(s) {
    return String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n");
}

try {
    var args = arguments;
    if (args.length < 2) {
        print("__FR_FATAL__:{\"error\":\"Usage: verify_engine.js -- <scratchWebInf> <utf8ManifestFile>\"}");
        java.lang.System.exit(2);
    }
    var scratchWebInfPath = args[0];
    var manifestPath = args[1];

    var Files = Java.type("java.nio.file.Files");
    var Paths = Java.type("java.nio.file.Paths");
    var StandardCharsets = Java.type("java.nio.charset.StandardCharsets");
    var pathList = Files.readAllLines(Paths.get(manifestPath), StandardCharsets.UTF_8);

    var ModuleContext = Java.type("com.fr.module.ModuleContext");
    var SimpleWork = Java.type("com.fr.workspace.simple.SimpleWork");
    var File = Java.type("java.io.File");

    var basicRoot = ModuleContext.parseRoot("headless-basic.xml");
    basicRoot.start();

    var scratchWebInf = new File(scratchWebInfPath);
    scratchWebInf.mkdirs();
    SimpleWork.checkIn(scratchWebInf.getAbsolutePath());

    ModuleContext.clear();
    var engineRoot = ModuleContext.parseRoot("headless-engine.xml");
    engineRoot.start();

    var WorkBook = Java.type("com.fr.main.impl.WorkBook");
    var FileInputStream = Java.type("java.io.FileInputStream");
    var StringWriter = Java.type("java.io.StringWriter");
    var PrintWriter = Java.type("java.io.PrintWriter");

    var allOk = true;
    for (var i = 0; i < pathList.size(); i++) {
        var path = String(pathList.get(i)).trim();
        if (!path) continue;
        var f = new File(path);
        if (!f.exists()) {
            allOk = false;
            print("__FR_RESULT__:{\"file\":\"" + esc(f.getName()) + "\",\"path\":\"" + esc(path) + "\",\"ok\":false,\"error\":\"File not found\"}");
            continue;
        }
        try {
            var wb = new WorkBook();
            var fis = new FileInputStream(f);
            try {
                wb.readStream(fis);
            } finally {
                fis.close();
            }
            var reportCount = wb.getReportCount();
            var tdCount = 0;
            var it = wb.getTableDataNameIterator();
            while (it.hasNext()) { it.next(); tdCount++; }

            var paramPane = wb.getReportParameterAttr();
            var paramWidgetCount = 0;
            if (paramPane != null && paramPane.getParameterUI() != null) {
                try {
                    paramWidgetCount = paramPane.getParameterUI().getContainer().getWidgetCount();
                } catch (pe) {
                    paramWidgetCount = -1;
                }
            }

            var sheetsJson = [];
            var totalColorBgCells = 0;
            var totalBorderCells = 0;
            var ColorBackground = Java.type("com.fr.base.background.ColorBackground");
            for (var r = 0; r < reportCount; r++) {
                var rep = wb.getReport(r);
                var sname = wb.getReportName(r);
                var rows = rep.getRowCount();
                var cols = rep.getColumnCount();
                var cellCount = 0;
                var sheetBgCells = 0;
                var cit = rep.cellIterator();
                while (cit.hasNext()) {
                    var ce = cit.next();
                    cellCount++;
                    var st = ce.getStyle();
                    if (st != null) {
                        var bg = st.getBackground();
                        if (bg != null && (bg instanceof ColorBackground)) {
                            totalColorBgCells++;
                            sheetBgCells++;
                        }
                        if (st.getBorderTop() > 0 || st.getBorderBottom() > 0 || st.getBorderLeft() > 0 || st.getBorderRight() > 0) {
                            totalBorderCells++;
                        }
                    }
                }
                sheetsJson.push("{\"name\":\"" + esc(sname) + "\",\"rows\":" + rows + ",\"cols\":" + cols + ",\"cells\":" + cellCount + ",\"colorBgCells\":" + sheetBgCells + "}");
            }
            var styleOk = totalColorBgCells > 0 && totalBorderCells > 0;
            if (!styleOk) allOk = false;
            print("__FR_RESULT__:{\"file\":\"" + esc(f.getName()) + "\",\"path\":\"" + esc(path) + "\",\"ok\":" + (styleOk ? "true" : "false") + ",\"sheets\":" + reportCount + ",\"datasets\":" + tdCount + ",\"paramWidgets\":" + paramWidgetCount + ",\"colorBgCells\":" + totalColorBgCells + ",\"borderCells\":" + totalBorderCells + ",\"sheetDetails\":[" + sheetsJson.join(",") + "]}" + (styleOk ? "" : ""));
        } catch (e) {
            allOk = false;
            var sw = new StringWriter();
            var pw = new PrintWriter(sw);
            if (e.printStackTrace) e.printStackTrace(pw);
            var trace = String(sw.toString()).split("\n").slice(0, 8).join("\n");
            print("__FR_RESULT__:{\"file\":\"" + esc(f.getName()) + "\",\"path\":\"" + esc(path) + "\",\"ok\":false,\"error\":\"" + esc(e) + "\",\"trace\":\"" + esc(trace) + "\"}");
        }
    }
    SimpleWork.checkOut();
    java.lang.System.exit(allOk ? 0 : 1);
} catch (fatal) {
    print("__FR_FATAL__:{\"error\":\"" + esc(fatal) + "\"}");
    java.lang.System.exit(2);
}
