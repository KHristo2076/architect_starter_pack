package workshop;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.engine.JupiterTestEngine;
import org.junit.platform.engine.discovery.DiscoverySelectors;
import org.junit.platform.launcher.core.LauncherConfig;
import org.junit.platform.launcher.core.LauncherDiscoveryRequestBuilder;
import org.junit.platform.launcher.core.LauncherFactory;
import org.junit.platform.launcher.listeners.SummaryGeneratingListener;
import org.junit.platform.launcher.listeners.TestExecutionSummary;

/** The supervisor accepts only the completed engine report for this invocation. */
public class JupiterRun {
    private static boolean isBehaviorFailure(TestExecutionSummary.Failure failure) {
        if (!failure.getTestIdentifier().isTest()) return false;
        Throwable error = failure.getException();
        if (error instanceof AssertionError) return true;
        if (!(error instanceof Exception)) return false;
        for (StackTraceElement frame : error.getStackTrace()) {
            String name = frame.getClassName();
            if (name.equals("TicketOffice") || name.startsWith("TicketOffice$")) return true;
        }
        return false;
    }

    public static void main(String[] args) throws Exception {
        String token = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8)).readLine();
        PrintStream report = System.err;
        var config = LauncherConfig.builder()
            .enableTestEngineAutoRegistration(false)
            .enableTestExecutionListenerAutoRegistration(false)
            .addTestEngines(new JupiterTestEngine())
            .build();
        var request = LauncherDiscoveryRequestBuilder.request()
            .selectors(DiscoverySelectors.selectClass("TicketOfficeTest"))
            .configurationParameter("junit.jupiter.execution.parallel.enabled", "false")
            .build();
        var listener = new SummaryGeneratingListener();
        LauncherFactory.create(config).execute(request, listener);
        var summary = listener.getSummary();
        for (var failure : summary.getFailures()) {
            Throwable error = failure.getException();
            report.printf("%s — %s: %s%n", failure.getTestIdentifier().getDisplayName(),
                          error.getClass().getSimpleName(), error.getMessage());
            for (StackTraceElement frame : error.getStackTrace()) {
                if ("TicketOfficeTest.java".equals(frame.getFileName())) {
                    report.println("  TicketOfficeTest.java, строка " + frame.getLineNumber());
                    break;
                }
            }
        }
        long behaviorFailures = summary.getFailures().stream().filter(JupiterRun::isBehaviorFailure).count();
        report.printf("%n%s %d %d %d %d %d %d%n", token, summary.getTestsSucceededCount(),
                      summary.getTestsFailedCount(), behaviorFailures, summary.getContainersFailedCount(),
                      summary.getTestsAbortedCount() + summary.getContainersAbortedCount(),
                      summary.getTestsSkippedCount() + summary.getContainersSkippedCount());
    }
}
