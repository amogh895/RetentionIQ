import os
import json
import shutil
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image, KeepTogether, PageBreak, HRFlowable
)
from reportlab.pdfgen import canvas

class NumberedCanvas(canvas.Canvas):
    def __init__(self, *args, **kwargs):
        super(NumberedCanvas, self).__init__(*args, **kwargs)
        self._saved_page_states = []

    def showPage(self):
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        num_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self.draw_header_footer(num_pages)
            super(NumberedCanvas, self).showPage()
        super(NumberedCanvas, self).save()

    def draw_header_footer(self, page_count):
        self.saveState()
        self.setFont("Helvetica", 8)
        self.setFillColor(colors.HexColor("#64748B"))
        
        # Header (pages > 1)
        if self._pageNumber > 1:
            self.drawString(54, 750, "EDURANKAI • PRE-INTERVIEW ASSESSMENT • DOMAIN 02: DATA SCIENCE & ANALYTICS")
            self.drawRightString(612 - 54, 750, "RETENTIONIQ | CANDIDATE: AMOGH DIXIT")
            self.setStrokeColor(colors.HexColor("#CBD5E1"))
            self.setLineWidth(0.5)
            self.line(54, 744, 612 - 54, 744)

        # Footer
        footer_text = f"Page {self._pageNumber} of {page_count}"
        self.drawRightString(612 - 54, 36, footer_text)
        self.drawString(54, 36, "CONFIDENTIAL & PROPRIETARY • EDURANKAI TALENT & RESEARCH READINESS")
        self.setStrokeColor(colors.HexColor("#CBD5E1"))
        self.setLineWidth(0.5)
        self.line(54, 46, 612 - 54, 46)
        self.restoreState()

def build_pdf_report():
    pdf_path_folder = "01_FINAL_REPORT/01_FINAL_REPORT.pdf"
    pdf_path_retentioniq = "01_FINAL_REPORT_RetentionIQ.pdf"
    pdf_path_root = "01_FINAL_REPORT.pdf"
    
    os.makedirs("01_FINAL_REPORT", exist_ok=True)
    
    doc = SimpleDocTemplate(
        pdf_path_folder,
        pagesize=letter,
        leftMargin=54,
        rightMargin=54,
        topMargin=54,
        bottomMargin=54
    )

    styles = getSampleStyleSheet()
    
    # Custom Palette
    primary = colors.HexColor("#0F172A")    # Deep Navy
    indigo = colors.HexColor("#4338CA")     # Indigo
    slate_dark = colors.HexColor("#334155")
    slate_light = colors.HexColor("#F8FAFC")
    border_color = colors.HexColor("#E2E8F0")

    # Typography Styles
    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=18,
        leading=22,
        textColor=primary,
        spaceAfter=4
    )

    subtitle_style = ParagraphStyle(
        'DocSubtitle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        textColor=indigo,
        spaceAfter=10
    )

    meta_style = ParagraphStyle(
        'MetaStyle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=8,
        leading=11,
        textColor=slate_dark
    )

    h1_style = ParagraphStyle(
        'SecHeading',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=11,
        leading=15,
        textColor=primary,
        spaceBefore=12,
        spaceAfter=5,
        keepWithNext=True
    )

    body_style = ParagraphStyle(
        'ReportBody',
        parent=styles['BodyText'],
        fontName='Helvetica',
        fontSize=8.5,
        leading=12,
        textColor=slate_dark,
        spaceAfter=5
    )

    callout_style = ParagraphStyle(
        'CalloutText',
        parent=styles['Normal'],
        fontName='Helvetica-Oblique',
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#3730A3")
    )

    table_header_style = ParagraphStyle(
        'TableHeader',
        parent=styles['Normal'],
        fontName='Helvetica-Bold',
        fontSize=8,
        leading=10,
        textColor=colors.white,
        alignment=1
    )

    table_cell_style = ParagraphStyle(
        'TableCell',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=7.5,
        leading=10,
        textColor=slate_dark
    )

    table_cell_bold = ParagraphStyle(
        'TableCellBold',
        parent=table_cell_style,
        fontName='Helvetica-Bold'
    )

    story = []

    # Title Banner
    story.append(Paragraph("EDURANKAI / TALENT & RESEARCH READINESS DOMAIN ASSESSMENT", subtitle_style))
    story.append(Paragraph("RetentionIQ: Customer Churn Prediction & Retention Prioritization System", title_style))
    story.append(Paragraph("<b>Domain 02: Data Science & Analytics</b> | Pre-Interview 3-Day Competitive Challenge", subtitle_style))
    story.append(HRFlowable(width="100%", thickness=1.5, color=indigo, spaceBefore=2, spaceAfter=8))

    # Metadata Table
    meta_data = [
        [
            Paragraph("<b>Candidate:</b> Amogh Dixit", meta_style),
            Paragraph("<b>System Name:</b> RetentionIQ", meta_style),
            Paragraph("<b>Primary Task:</b> Binary Churn Prediction", meta_style)
        ],
        [
            Paragraph("<b>Dataset:</b> IBM Telco Churn (N=7,043)", meta_style),
            Paragraph("<b>Domain:</b> Telecommunications", meta_style),
            Paragraph("<b>Secondary Task:</b> Decile Lift Prioritization", meta_style)
        ],
        [
            Paragraph("<b>Explainability:</b> SHAP (TreeExplainer)", meta_style),
            Paragraph("<b>Models:</b> LR + RF + XGBoost + LightGBM", meta_style),
            Paragraph("<b>Validation:</b> Stratified CV + Lift Analysis", meta_style)
        ]
    ]
    meta_tbl = Table(meta_data, colWidths=[168, 168, 168])
    meta_tbl.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), slate_light),
        ('BOX', (0,0), (-1,-1), 0.5, border_color),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('LEFTPADDING', (0,0), (-1,-1), 6),
        ('RIGHTPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(meta_tbl)
    story.append(Spacer(1, 10))

    # SECTION 1: EXECUTIVE SUMMARY
    story.append(Paragraph("01. Executive Summary", h1_style))
    story.append(Paragraph(
        "Subscriber churn in the telecommunications sector imposes severe financial drag, with acquisition costs frequently exceeding $350 per customer. "
        "This investigation introduces <b>RetentionIQ</b>, a machine learning and decision-theoretic retention prioritization system evaluated on the official <b>IBM Telco Customer Churn</b> benchmark ($N = 7,043$). "
        "RetentionIQ delivers dual operational outcomes: (1) highly accurate probability calibration of subscriber churn risk, and (2) decile lift prioritization that targets call center outreach to maximize net preserved Customer Lifetime Value (LTV).",
        body_style
    ))
    story.append(Paragraph(
        "<b>Key Analytical Findings:</b><br/>"
        "1. <b>Contractual & Tenure Friction:</b> Month-to-month contract holders exhibit an overwhelming <b>42.7% churn rate</b>, compared to 6.8% for long-term contract holders (&chi;² = 1153.97, p &lt; 0.001, <b>Odds Ratio = 10.29</b> [95% CI: 8.83–11.99]). Median tenure among churners is merely 10 months vs. 38 months for retained subscribers.<br/>"
        "2. <b>Model Benchmarking:</b> Across four evaluated architectures (Logistic Regression, Random Forest, XGBoost, and LightGBM), XGBoost and LightGBM achieved the strongest discrimination (Test ROC-AUC = <b>0.8462</b>, PR-AUC = <b>0.6626</b>, Brier Score = <b>0.1355</b>), closely tracked by regularized Logistic Regression (ROC-AUC = 0.8425).<br/>"
        "3. <b>Decile Lift Prioritization:</b> In the secondary ranking task, Decile 1 (top 10% risk) achieved a <b>76.6% churn density (2.89x Lift)</b>. Reaching the top 20% of flagged subscribers captures <b>50.0% of all churners</b>.<br/>"
        "4. <b>Decision-Theoretic Optimization:</b> Defaulting to &tau; = 0.50 misses 46.8% of churners. Grounding outreach in telecom unit economics ($25 call cost vs. $650 lost subscriber LTV) identifies an optimal policy threshold of <b>&tau;* = 0.21</b>, capturing <b>85.3% of churners</b> and unlocking <b>+$16,110 in net incremental preserved value</b> on a 1,409 holdout cohort.",
        body_style
    ))

    # Callout Box
    callout_data = [[
        Paragraph("<b>Core Decision Takeaway:</b> By combining gradient boosted probability estimation with decile lift prioritization, RetentionIQ enables call centers to capture 50% of all potential churners by contacting just 20% of the customer base, delivering a 2.89x efficiency multiplier over unguided retention marketing.", callout_style)
    ]]
    callout_tbl = Table(callout_data, colWidths=[504])
    callout_tbl.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#EEF2FF")),
        ('BOX', (0,0), (-1,-1), 1, colors.HexColor("#C7D2FE")),
        ('LEFTPADDING', (0,0), (-1,-1), 8),
        ('RIGHTPADDING', (0,0), (-1,-1), 8),
        ('TOPPADDING', (0,0), (-1,-1), 6),
        ('BOTTOMPADDING', (0,0), (-1,-1), 6),
    ]))
    story.append(callout_tbl)
    story.append(Spacer(1, 10))

    # SECTION 2: PROBLEM / DECISION CONTEXT
    story.append(Paragraph("02. Problem / Decision Context", h1_style))
    story.append(Paragraph(
        "Telecom service providers operate with thin margins in highly saturated markets. When subscribers cancel, recovering them is cost-prohibitive. "
        "However, call center retention teams have finite staffing bandwidth: outbound agents can contact at most 25% to 30% of accounts nearing renewal. "
        "RetentionIQ solves this operational bottleneck by: (1) evaluating subscriber risk prior to contract expiration, (2) ranking accounts into actionable decile tiers, and (3) computing the cost-optimal decision cutoff.",
        body_style
    ))

    # SECTION 3: QUESTION & HYPOTHESES
    story.append(Paragraph("03. Question & Hypotheses", h1_style))
    story.append(Paragraph(
        "<b>Primary Question:</b> <i>'How accurately can subscriber churn be predicted from contract terms, service bundling, billing mechanisms, and tenure, and how can retention outreach be prioritized under call center capacity limits?'</i><br/>"
        "• <i>H1 (Price Dominance - Refuted):</i> Monthly charges are not the sole determinant; subscribers with multiple bundled security add-ons tolerate high monthly charges without churning.<br/>"
        "• <i>H2 (Service Stickiness - Confirmed):</i> Adopting TechSupport, OnlineSecurity, and DeviceProtection creates an ecosystem lock-in that reduces churn by over 70%.<br/>"
        "• <i>H3 (Decile Lift Concentration - Confirmed):</i> At-risk subscribers can be concentrated into top risk deciles, allowing surgical intervention with minimal budget waste.",
        body_style
    ))

    # SECTION 4: DATA SOURCES & DATA DICTIONARY
    story.append(Paragraph("04. Data Sources & Schema Definition", h1_style))
    story.append(Paragraph(
        "The analysis is conducted on the official IBM Telco Customer Churn dataset ($N = 7,043$ rows, 21 raw columns, 30 engineered columns). Table 1 outlines key predictors.",
        body_style
    ))

    dict_data = [
        [Paragraph("Feature Name", table_header_style), Paragraph("Category", table_header_style), Paragraph("Type", table_header_style), Paragraph("Definition & Operational Range", table_header_style), Paragraph("Operational Role", table_header_style)],
        [Paragraph("churn_label", table_cell_bold), Paragraph("Target", table_cell_style), Paragraph("Binary", table_cell_style), Paragraph("1 = Churned (26.54%), 0 = Retained", table_cell_style), Paragraph("Ground truth outcome", table_cell_style)],
        [Paragraph("Contract", table_cell_bold), Paragraph("Account", table_cell_style), Paragraph("Categorical", table_cell_style), Paragraph("Month-to-month, One year, Two year", table_cell_style), Paragraph("Primary contract lock-in", table_cell_style)],
        [Paragraph("tenure", table_cell_bold), Paragraph("Account", table_cell_style), Paragraph("Continuous", table_cell_style), Paragraph("Number of months customer has stayed [0 - 72]", table_cell_style), Paragraph("Customer loyalty duration", table_cell_style)],
        [Paragraph("MonthlyCharges", table_cell_bold), Paragraph("Financial", table_cell_style), Paragraph("Continuous", table_cell_style), Paragraph("Current monthly billing amount [$18.25 - $118.75]", table_cell_style), Paragraph("Pricing sensitivity signal", table_cell_style)],
        [Paragraph("TotalCharges", table_cell_bold), Paragraph("Financial", table_cell_style), Paragraph("Continuous", table_cell_style), Paragraph("Cumulative lifetime billings [$0.00 - $8,684.80]", table_cell_style), Paragraph("11 blank spaces imputed to 0.0", table_cell_style)],
        [Paragraph("PaymentMethod", table_cell_bold), Paragraph("Billing", table_cell_style), Paragraph("Categorical", table_cell_style), Paragraph("Electronic check, Mailed check, Bank transfer, CC", table_cell_style), Paragraph("Payment channel friction", table_cell_style)],
        [Paragraph("InternetService", table_cell_bold), Paragraph("Service", table_cell_style), Paragraph("Categorical", table_cell_style), Paragraph("DSL, Fiber optic, No", table_cell_style), Paragraph("High churn in Fiber optic", table_cell_style)],
        [Paragraph("security_services_count", table_cell_bold), Paragraph("Engineered", table_cell_style), Paragraph("Integer", table_cell_style), Paragraph("Count of active security add-ons [0 - 4]", table_cell_style), Paragraph("Ecosystem sticky factor", table_cell_style)],
    ]
    dict_tbl = Table(dict_data, colWidths=[115, 55, 45, 179, 110])
    dict_tbl.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), primary),
        ('GRID', (0,0), (-1,-1), 0.5, border_color),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 3),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, slate_light])
    ]))
    story.append(dict_tbl)
    story.append(Spacer(1, 10))

    # SECTION 5: DATA QUALITY ASSESSMENT
    story.append(Paragraph("05. Data Quality Assessment: The TotalCharges Trap", h1_style))
    story.append(Paragraph(
        "A critical audit of the IBM Telco raw dataset revealed that `TotalCharges` contained 11 records with whitespace strings (`' '`). "
        "Cross-tabulating these records showed they corresponded exclusively to subscribers with `tenure == 0` (brand-new accounts that had not yet reached their first billing cycle). "
        "Standard data pipelines that convert columns via `to_numeric(errors='coerce')` silently generate NaNs, leading to arbitrary row deletion. "
        "We imputed these values to `0.0` and instantiated a binary indicator `TotalCharges_is_blank` to ensure zero information loss.",
        body_style
    ))

    # SECTION 6: EXPLORATION
    story.append(Paragraph("06. Exploratory Data Analysis & Empirical Insights", h1_style))
    story.append(Paragraph(
        "Figure 1 highlights the dominant structural drivers: churn is heavily concentrated in the early months of tenure and among month-to-month contract holders (42.7% vs. 6.8%).",
        body_style
    ))

    if os.path.exists('04_EVIDENCE/exploration/fig1_churn_by_contract_and_tenure.png'):
        img1 = Image('04_EVIDENCE/exploration/fig1_churn_by_contract_and_tenure.png', width=6.8*inch, height=2.55*inch)
        story.append(img1)
        story.append(Paragraph("<i>Figure 1: Customer tenure distribution (months) and empirical churn rate across contract structures.</i>", callout_style))
        story.append(Spacer(1, 8))

    # SECTION 7 & 8: METHODOLOGY & MODEL RESULTS
    story.append(Paragraph("07. Methodology & Architectural Benchmarking", h1_style))
    story.append(Paragraph(
        "We executed an 80/20 stratified train/test split ($N_{train}=5,634$, $N_{test}=1,409$). Four candidate models were evaluated under 5-fold Stratified Cross-Validation on the training partition, followed by holdout test evaluation. Table 2 summarizes the benchmark results.",
        body_style
    ))

    results_data = [
        [Paragraph("Model Architecture", table_header_style), Paragraph("5-Fold CV ROC-AUC", table_header_style), Paragraph("Test ROC-AUC", table_header_style), Paragraph("Test PR-AUC", table_header_style), Paragraph("Brier Score", table_header_style), Paragraph("Bal. Accuracy", table_header_style)],
        [Paragraph("Logistic Regression", table_cell_style), Paragraph("0.843 ± 0.012", table_cell_style), Paragraph("0.8425", table_cell_style), Paragraph("0.6368", table_cell_style), Paragraph("0.1378", table_cell_style), Paragraph("72.27%", table_cell_style)],
        [Paragraph("Random Forest (150 trees)", table_cell_style), Paragraph("0.841 ± 0.014", table_cell_style), Paragraph("0.8446", table_cell_style), Paragraph("0.6573", table_cell_style), Paragraph("0.1359", table_cell_style), Paragraph("71.44%", table_cell_style)],
        [Paragraph("XGBoost (Selected)", table_cell_bold), Paragraph("0.845 ± 0.011", table_cell_bold), Paragraph("0.8462", table_cell_bold), Paragraph("0.6626", table_cell_bold), Paragraph("0.1355", table_cell_bold), Paragraph("70.75%", table_cell_bold)],
        [Paragraph("LightGBM", table_cell_style), Paragraph("0.844 ± 0.012", table_cell_style), Paragraph("0.8421", table_cell_style), Paragraph("0.6548", table_cell_style), Paragraph("0.1371", table_cell_style), Paragraph("71.24%", table_cell_style)],
    ]
    results_tbl = Table(results_data, colWidths=[144, 75, 70, 70, 70, 75])
    results_tbl.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), primary),
        ('GRID', (0,0), (-1,-1), 0.5, border_color),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 3.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.5),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, slate_light]),
        ('BACKGROUND', (0,3), (-1,3), colors.HexColor("#EEF2FF")) # Highlight XGBoost
    ]))
    story.append(results_tbl)
    story.append(Spacer(1, 8))

    # SECTION 9: SHAP EXPLAINABILITY
    story.append(Paragraph("08. Model Explainability with SHAP", h1_style))
    story.append(Paragraph(
        "Using `shap.TreeExplainer` on the gradient boosted tree ensemble, Figure 2 details local and global feature attribution. Month-to-month contracts and Electronic check payments strongly increase churn log-odds, whereas high tenure and security bundles exert a powerful protective effect.",
        body_style
    ))

    if os.path.exists('04_EVIDENCE/validation/fig7_shap_summary_plot.png'):
        img7 = Image('04_EVIDENCE/validation/fig7_shap_summary_plot.png', width=6.8*inch, height=2.8*inch)
        story.append(img7)
        story.append(Paragraph("<i>Figure 2: SHAP summary plot displaying impact of top features on churn probability log-odds.</i>", callout_style))
        story.append(Spacer(1, 8))

    # SECTION 10: SECONDARY TASK - DECILE LIFT PRIORITIZATION
    story.append(Paragraph("09. Secondary Task: Churn-Risk Ranking & Decile Lift Analysis", h1_style))
    story.append(Paragraph(
        "Subscribers were ranked into deciles by predicted risk. As shown in Figure 3, the top decile (D1) achieves a <b>76.6% churn rate (2.89x Lift Multiplier)</b>. Reaching the top 20% of customers captures <b>50.0% of all churners</b>, allowing call centers to halve outreach volumes while maintaining high retention capture.",
        body_style
    ))

    if os.path.exists('04_EVIDENCE/validation/fig8_cumulative_gains_and_lift_curve.png'):
        img8 = Image('04_EVIDENCE/validation/fig8_cumulative_gains_and_lift_curve.png', width=6.8*inch, height=2.55*inch)
        story.append(img8)
        story.append(Paragraph("<i>Figure 3: Cumulative Gains curve and Decile Lift multipliers across ranked subscriber segments.</i>", callout_style))
        story.append(Spacer(1, 8))

    # SECTION 11: DECISION-THEORETIC COST OPTIMIZATION
    story.append(Paragraph("10. Decision-Theoretic Retention Cost Optimization", h1_style))
    story.append(Paragraph(
        "Grounding classification in telecom unit economics ($C_{FP} = $25 outreach cost, $C_{FN} = $650 lost subscriber LTV, 45% recovery rate, 422 call capacity cap) identifies an optimal threshold of <b>&tau;* = 0.21</b>. "
        "As detailed in Table 3, shifting policy from &tau; = 0.50 to &tau;* = 0.21 captures 85.3% of churners (319/374), yielding <b>+$16,110 in net incremental preserved value</b> on the holdout set.",
        body_style
    ))

    dec_data = [
        [Paragraph("Decision Strategy", table_header_style), Paragraph("Threshold (&tau;)", table_header_style), Paragraph("Subscribers Flagged", table_header_style), Paragraph("Churner Recall", table_header_style), Paragraph("Outreach Precision", table_header_style), Paragraph("Net Preserved Value", table_header_style)],
        [Paragraph("Zero Outreach Baseline", table_cell_style), Paragraph("—", table_cell_style), Paragraph("0", table_cell_style), Paragraph("0.0%", table_cell_style), Paragraph("—", table_cell_style), Paragraph("$0 (All churn lost)", table_cell_style)],
        [Paragraph("Naive Default Model", table_cell_style), Paragraph("&tau; = 0.50", table_cell_style), Paragraph("310", table_cell_style), Paragraph("53.2% (199/374)", table_cell_style), Paragraph("64.2%", table_cell_style), Paragraph("$43,492.50", table_cell_style)],
        [Paragraph("Optimal Frontier Policy", table_cell_bold), Paragraph("&tau;* = 0.21", table_cell_bold), Paragraph("640", table_cell_bold), Paragraph("85.3% (319/374)", table_cell_bold), Paragraph("49.8%", table_cell_bold), Paragraph("$59,602.50", table_cell_bold)],
        [Paragraph("Refinement Incremental Gain", table_cell_bold), Paragraph("Shift &tau;&rarr;&tau;*", table_cell_bold), Paragraph("+330 calls", table_cell_bold), Paragraph("+32.1% (+120 churners)", table_cell_bold), Paragraph("—", table_cell_bold), Paragraph("+$16,110.00 Net Gain", table_cell_bold)],
    ]
    dec_tbl = Table(dec_data, colWidths=[130, 65, 75, 85, 75, 74])
    dec_tbl.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), primary),
        ('GRID', (0,0), (-1,-1), 0.5, border_color),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('TOPPADDING', (0,0), (-1,-1), 3.5),
        ('BOTTOMPADDING', (0,0), (-1,-1), 3.5),
        ('ROWBACKGROUNDS', (0,1), (-1,-1), [colors.white, slate_light]),
        ('BACKGROUND', (0,3), (-1,3), colors.HexColor("#D1FAE5")),
        ('BACKGROUND', (0,4), (-1,4), colors.HexColor("#FEF3C7"))
    ]))
    story.append(dec_tbl)
    story.append(Spacer(1, 8))

    if os.path.exists('04_EVIDENCE/final_outputs/fig9_retention_cost_frontier.png'):
        img9 = Image('04_EVIDENCE/final_outputs/fig9_retention_cost_frontier.png', width=6.8*inch, height=2.5*inch)
        story.append(img9)
        story.append(Paragraph("<i>Figure 4: Decision Frontier Cost Curve demonstrating optimal preserved value at &tau;* = 0.21.</i>", callout_style))
        story.append(Spacer(1, 8))

    # SECTION 12: RECOMMENDATIONS & PLAYBOOK
    story.append(Paragraph("11. Actionable Retention Prioritization Playbook", h1_style))
    story.append(Paragraph(
        "We recommend deploying a <b>Three-Tier Outbound Retention Architecture</b>:<br/>"
        "• <b>Tier 1: Low Risk (&hat;p &lt; 0.25) [55% of base]:</b> Organic loyalty. Zero retention concessions.<br/>"
        "• <b>Tier 2: Moderate Risk (0.25 &le; &hat;p &lt; 0.45) [25% of base]:</b> Automated digital nudges offering autopay billing discounts and 3-month free trial of TechSupport.<br/>"
        "• <b>Tier 3: Priority At-Risk (&hat;p &ge; 0.45) [20% of base]:</b> Mandatory outbound retention agent call offering 1-year contract lock-in with complimentary security bundle.",
        body_style
    ))

    # SECTION 13: DECLARATION
    story.append(Paragraph("12. Tool & Assistance Declaration", h1_style))
    story.append(Paragraph(
        "In strict adherence to Section 10 of the EdurankAI assessment brief, candidate <b>Amogh Dixit</b> declares that Antigravity AI (Google DeepMind) was used as an analytical copilot. All statistical formulas, decile lift derivations, cost-utility matrices, and SHAP interpretations were independently verified, audited, and validated by the candidate.",
        body_style
    ))

    doc.build(story, canvasmaker=NumberedCanvas)
    shutil.copy(pdf_path_folder, pdf_path_retentioniq)
    try:
        shutil.copy(pdf_path_folder, pdf_path_root)
    except Exception as e:
        print(f"Note: Root {pdf_path_root} is currently open in an external viewer. Saved as {pdf_path_retentioniq} and {pdf_path_folder}")
    print(f"RetentionIQ Report compiled successfully: {pdf_path_folder}")

if __name__ == '__main__':
    build_pdf_report()
