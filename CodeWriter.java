import javax.swing.*;
import javax.swing.border.CompoundBorder;
import javax.swing.border.EmptyBorder;
import javax.swing.border.LineBorder;
import java.awt.*;
import java.awt.event.ActionEvent;
import java.awt.event.ComponentAdapter;
import java.awt.event.ComponentEvent;
import java.awt.event.FocusAdapter;
import java.awt.event.FocusEvent;
import java.awt.font.FontRenderContext;
import java.awt.font.GlyphVector;
import java.awt.geom.AffineTransform;
import java.awt.geom.Arc2D;
import java.awt.geom.Ellipse2D;
import java.awt.geom.Rectangle2D;
import java.awt.geom.RoundRectangle2D;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.awt.geom.FlatteningPathIterator;
import java.awt.geom.Line2D;
import java.awt.geom.Path2D;
import java.awt.geom.PathIterator;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.nio.charset.MalformedInputException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import javax.imageio.ImageIO;
import javax.swing.filechooser.FileNameExtensionFilter;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;

public class AnimatedCodeWriter extends JFrame {

    private JPanel mainPanel;
    private JPanel codeInputPanel;
    private JPanel whiteboardOuterPanel;
    private JSplitPane editorBoardSplitPane;

    private boolean isWhiteboardMaximized = false;
    private JButton maximizeButton;

    private JTextArea codeInput;

    private WhiteboardPanel whiteboard;
    private JScrollPane boardScrollPane;

    private JSlider speedSlider;
    private JTextField speedInput;
    private JLabel speedLabel;
    private JLabel progressLabel;
    private JProgressBar progressBar;

    private JButton startButton;
    private JButton pauseButton;
    private JButton resumeButton;
    private JButton resetButton;

    private final Timer timer;

    private String code = "";

    private int writtenCharacters = 0;

    private boolean isPlaying = false;
    private boolean isPaused = false;

    private double writingSpeed = 1.0;
    private HandVisualMode handVisualMode = HandVisualMode.HAND_WITH_MARKER;

    private enum HandVisualMode {
        HAND_WITH_MARKER("Hand with Marker"),
        MARKER_ONLY("Marker only"),
        NOTHING("Nothing");

        final String label;

        HandVisualMode(String label) {
            this.label = label;
        }
    }

    // Continuous stroke-level progress for realistic handwriting
    private double writingCursor = 0.0;
    private double penPauseRemaining = 0.0;
    private double lastAngle = -0.68;

    private long lastTickTime = 0;

    private JButton uploadButton;
    private JComboBox<String> shapeChooser;

    // Digital board tools (mouse)
    private enum BoardTool {
        POINTER("SCROLL"), PEN("PEN"), ERASER("ERASER"), FILL("FILL"), TEXT("TEXT"), HIGHLIGHT("HIGHLIGHT"),
        LINE("LINE"), ARROW("ARROW"), RECT("RECT"), ELLIPSE("ELLIPSE");

        final String label;

        BoardTool(String label) {
            this.label = label;
        }

        // Line, arrow, rectangle and ellipse are dragged out and placed when the mouse is released
        boolean isShape() {
            return this == LINE || this == ARROW || this == RECT || this == ELLIPSE;
        }
    }

    private BoardTool activeTool = BoardTool.POINTER;
    private Color penColour = new Color(20, 20, 20);
    private int penWidth = 3;
    private String textFontName = "Arial";
    private int textFontSize = 24;
    private boolean textBold;
    private boolean textItalic;
    private boolean textUnderline;
    private JButton colourButton;

    // Board size (zoom), pen opacity, and the tool rows that can be hidden
    private double boardZoom = 1.0;
    private int penOpacity = 100;
    private JPanel toolsPanel;
    private JButton toggleToolsButton;

    // A text typed with the TEXT tool
    private record TextItem(String text, int x, int y, Font font, Color color, int width, int height, boolean underline) {
    }

    private static final int TIMER_DELAY = 16; // ~60 FPS for smooth stroke interpolation

    // Speed of shapes / images in pixels per second at 1.00x writing speed
    private static final double ARTWORK_SPEED_PX_PER_SEC = 240.0;

    // Hand picture (Hand.png, next to the .java file) and where its pen tip is inside the picture
    private static final String HAND_IMAGE_FILE = "Hand.png";
    private static final String HAND_IMAGE_PATH = "D:\\LEARNING\\DSA Practice\\Hand.png";
    private static final double HAND_SCALE = 0.30;
    private static final double HAND_TIP_X = 64;
    private static final double HAND_TIP_Y = 78;
    private static final BufferedImage HAND_IMAGE = loadAssetImage(HAND_IMAGE_FILE);

    // Images are sampled on a grid of IMAGE_CELL-pixel cells
    private static final int IMAGE_CELL = 3;
    private static final int IMAGE_MAX_COLS = 140;   // 420 px wide on the board
    private static final int IMAGE_MAX_ROWS = 120;   // 360 px tall on the board
    private static final float EDGE_THRESHOLD = 120f;

    // Multi-image upload: at most this many images per selection
    private static final int MAX_IMAGE_UPLOAD = 20;

    // Colour fill cost per grid cell, in the same "pixels of travel" units as the sketch lines
    private static final double FILL_COST_PER_CELL = 1.0;

    private static final int LEFT_MARGIN = 5;
    private static final int TOP_MARGIN = 5;

    private static final int EXTRA_LINE_SPACING = 1;

    private static final int FONT_SIZE = 12;

    private static final Font WRITING_FONT =
            new Font("Segoe Print", Font.PLAIN, FONT_SIZE);

    private static final Color BLACK =
            new Color(20, 20, 20);

    private static final Color GREEN =
            new Color(22, 140, 65);

    private static final Color YELLOW =
            new Color(190, 145, 0);

    private static final Color BLUE =
            new Color(35, 95, 205);

    private static final Color RED =
            new Color(215, 45, 45);

    private static class GlyphLibraryHolder {
        static final HandwritingGlyphLibrary INSTANCE = new HandwritingGlyphLibrary();
    }

    static HandwritingGlyphLibrary getGlyphLibrary() {
        return GlyphLibraryHolder.INSTANCE;
    }

    public AnimatedCodeWriter() {

        setTitle("Code Writer - DSA Studio");

        setSize(1500, 900);

        setMinimumSize(new Dimension(1150, 700));

        setDefaultCloseOperation(JFrame.EXIT_ON_CLOSE);

        setLocationRelativeTo(null);

        createGUI();

        timer = new Timer(
                TIMER_DELAY,
                e -> animateWriting()
        );
        timer.setCoalesce(true);

        // Register keyboard shortcuts
        setupKeyboardShortcuts();

        updateButtons();
        loadCode();
    }

    private void setupKeyboardShortcuts() {

        JRootPane root = getRootPane();

        InputMap inputMap = root.getInputMap(
                JComponent.WHEN_IN_FOCUSED_WINDOW
        );

        ActionMap actionMap = root.getActionMap();

        // SPACE - Pause / Resume
        inputMap.put(
                KeyStroke.getKeyStroke("SPACE"),
                "pauseResume"
        );

        actionMap.put("pauseResume", new AbstractAction() {
            @Override
            public void actionPerformed(ActionEvent e) {

                if (timer.isRunning()) {
                    pauseWriting();
                } else {
                    resumeWriting();
                }
            }
        });

        // Override SPACE key for all buttons
        JButton[] buttons = {
                startButton,
                pauseButton,
                resumeButton,
                resetButton
        };

        for (JButton button : buttons) {

            button.getInputMap(
                    JComponent.WHEN_FOCUSED
            ).put(
                    KeyStroke.getKeyStroke("SPACE"),
                    "pauseResume"
            );

            button.getActionMap().put(
                    "pauseResume",
                    actionMap.get("pauseResume")
            );
        }

        // ENTER - Start writing
        inputMap.put(
                KeyStroke.getKeyStroke("ENTER"),
                "startWriting"
        );

        actionMap.put("startWriting", new AbstractAction() {
            @Override
            public void actionPerformed(ActionEvent e) {

                if (!timer.isRunning()) {
                    startWriting();
                }
            }
        });

        // ESC - Reset writing
        inputMap.put(
                KeyStroke.getKeyStroke("ESCAPE"),
                "resetWriting"
        );

        actionMap.put("resetWriting", new AbstractAction() {
            @Override
            public void actionPerformed(ActionEvent e) {
                resetWriting();
            }
        });

        // UP ARROW - Scroll whiteboard up
        inputMap.put(
                KeyStroke.getKeyStroke("UP"),
                "scrollUp"
        );

        actionMap.put("scrollUp", new AbstractAction() {
            @Override
            public void actionPerformed(ActionEvent e) {

                JScrollBar bar =
                        boardScrollPane.getVerticalScrollBar();

                bar.setValue(
                        bar.getValue() - bar.getUnitIncrement(-1)
                );
            }
        });

        // DOWN ARROW - Scroll whiteboard down
        inputMap.put(
                KeyStroke.getKeyStroke("DOWN"),
                "scrollDown"
        );

        actionMap.put("scrollDown", new AbstractAction() {
            @Override
            public void actionPerformed(ActionEvent e) {

                JScrollBar bar =
                        boardScrollPane.getVerticalScrollBar();

                bar.setValue(
                        bar.getValue() + bar.getUnitIncrement(1)
                );
            }
        });
    }

    // ==========================================
    // MAIN GUI
    // ==========================================

    private void createGUI() {

        setLayout(new BorderLayout(10, 10));

        getContentPane().setBackground(
                new Color(235, 240, 247)
        );

        JPanel header = new JPanel(
                new BorderLayout()
        );

        header.setBackground(
                new Color(25, 35, 55)
        );

        header.setBorder(
                new EmptyBorder(15, 22, 15, 22)
        );

        JLabel title = new JLabel(
                "ANIMATED CODE WRITER"
        );

        title.setFont(
                new Font("Arial", Font.BOLD, 24)
        );

        title.setForeground(Color.WHITE);

        JLabel subtitle = new JLabel(
                "Human-style Java code writing on a clean whiteboard"
        );

        subtitle.setForeground(
                new Color(190, 205, 225)
        );

        subtitle.setFont(
                new Font("Arial", Font.PLAIN, 13)
        );

        JPanel heading = new JPanel(
                new GridLayout(2, 1)
        );

        heading.setOpaque(false);

        heading.add(title);
        heading.add(subtitle);

        header.add(
                heading,
                BorderLayout.CENTER
        );

        add(header, BorderLayout.NORTH);

        mainPanel = new JPanel(new BorderLayout());

        mainPanel.setBackground(
                new Color(235, 240, 247)
        );

        mainPanel.setBorder(
                new EmptyBorder(12, 12, 12, 12)
        );

        codeInputPanel = createCodePanel();

        whiteboardOuterPanel = createWhiteboardPanel();

        editorBoardSplitPane = new JSplitPane(
                JSplitPane.HORIZONTAL_SPLIT,
                codeInputPanel,
                whiteboardOuterPanel
        );
        editorBoardSplitPane.setContinuousLayout(true);
        editorBoardSplitPane.setResizeWeight(0.5);
        editorBoardSplitPane.setDividerSize(8);
        editorBoardSplitPane.setBorder(null);
        editorBoardSplitPane.setDividerLocation(0.5);
        codeInputPanel.setMinimumSize(new Dimension(300, 200));
        whiteboardOuterPanel.setMinimumSize(new Dimension(400, 200));

        mainPanel.add(editorBoardSplitPane, BorderLayout.CENTER);

        add(mainPanel, BorderLayout.CENTER);

        add(
                createControlPanel(),
                BorderLayout.SOUTH
        );
    }

    // ==========================================
    // CODE INPUT PANEL
    // ==========================================

    private JPanel createCodePanel() {

        JPanel panel = new JPanel(
                new BorderLayout(8, 8)
        );

        panel.setBackground(Color.WHITE);

        panel.setBorder(
                new CompoundBorder(
                        new LineBorder(
                                new Color(210, 220, 230)
                        ),
                        new EmptyBorder(12, 12, 12, 12)
                )
        );

        JLabel heading = new JLabel(
                "CODE / TEXT INPUT"
        );

        heading.setFont(
                new Font("Arial", Font.BOLD, 17)
        );

        codeInput = new JTextArea();

        codeInput.setFont(
                new Font("Consolas", Font.PLAIN, 15)
        );

        codeInput.setTabSize(4);

        codeInput.setMargin(
                new Insets(12, 12, 12, 12)
        );

        codeInput.setText(
                """
                import java.util.HashSet;

                class Solution {

                    public int lengthOfLongestSubstring(String s) {

                        HashSet<Character> seen = new HashSet<>();
                        int left = 0;
                        int maxLength = 0;

                        for (int right = 0; right < s.length(); right++) {

                            while (seen.contains(s.charAt(right))) {
                                seen.remove(s.charAt(left));
                                left++;
                            }

                            seen.add(s.charAt(right));

                            int currentLength = right - left + 1;

                            if (currentLength > maxLength) {
                                maxLength = currentLength;
                            }
                        }

                        return maxLength;
                    }
                }"""
        );

        JScrollPane inputScroll = new JScrollPane(
                codeInput
        );

        JButton loadButton = new JButton(
                "LOAD CODE"
        );

        loadButton.setFont(
                new Font("Arial", Font.BOLD, 13)
        );

        loadButton.addActionListener(
                e -> loadCode()
        );

        panel.add(
                heading,
                BorderLayout.NORTH
        );

        panel.add(
                inputScroll,
                BorderLayout.CENTER
        );

        uploadButton = new JButton(
                "UPLOAD FILE"
        );

        uploadButton.setFont(
                new Font("Arial", Font.BOLD, 13)
        );

        uploadButton.addActionListener(
                e -> uploadTextFile()
        );

        JPanel southButtons = new JPanel(
                new GridLayout(1, 2, 8, 0)
        );

        southButtons.setOpaque(false);

        southButtons.add(loadButton);
        southButtons.add(uploadButton);

        panel.add(
                southButtons,
                BorderLayout.SOUTH
        );

        return panel;
    }

    // ==========================================
    // WHITEBOARD PANEL
    // ==========================================

    private JPanel createWhiteboardPanel() {

        JPanel panel = new JPanel(
                new BorderLayout(8, 8)
        );

        panel.setBackground(Color.WHITE);

        panel.setBorder(
                new CompoundBorder(
                        new LineBorder(
                                new Color(210, 220, 230)
                        ),
                        new EmptyBorder(12, 12, 12, 12)
                )
        );

        JPanel headingPanel = new JPanel(
                new BorderLayout()
        );

        headingPanel.setOpaque(false);

        JLabel heading = new JLabel("WHITEBOARD");

        heading.setFont(
                new Font("Arial", Font.BOLD, 17)
        );

        maximizeButton = new JButton("MAXIMIZE");

        maximizeButton.setFont(
                new Font("Arial", Font.BOLD, 11)
        );

        maximizeButton.setFocusPainted(false);

        maximizeButton.addActionListener(
                e -> toggleWhiteboardMaximize()
        );

        headingPanel.add(heading, BorderLayout.WEST);

        // Dropdown menus in the middle of the heading
        headingPanel.add(createBoardMenuBar(), BorderLayout.CENTER);

        // Board size, show/hide tools, and maximize on the right
        JComboBox<String> zoomBox = new JComboBox<>(
                new String[]{"50%", "75%", "100%", "125%", "150%", "200%"}
        );
        zoomBox.setSelectedItem("100%");
        zoomBox.setToolTipText("Board size");
        zoomBox.addActionListener(e -> setBoardZoom(
                Integer.parseInt(((String) zoomBox.getSelectedItem()).replace("%", "")) / 100.0
        ));

        toggleToolsButton = new JButton("HIDE TOOLS");
        toggleToolsButton.setFont(new Font("Arial", Font.BOLD, 11));
        toggleToolsButton.setFocusPainted(false);
        toggleToolsButton.addActionListener(e -> toggleTools());

        JPanel rightButtons = new JPanel(new FlowLayout(FlowLayout.RIGHT, 6, 0));
        rightButtons.setOpaque(false);
        rightButtons.add(new JLabel("Size:"));
        rightButtons.add(zoomBox);
        rightButtons.add(toggleToolsButton);
        rightButtons.add(maximizeButton);

        headingPanel.add(rightButtons, BorderLayout.EAST);

        JPanel toolbar = createDrawingToolbar();
        toolsPanel = toolbar;

        whiteboard = new WhiteboardPanel();

        boardScrollPane = new JScrollPane(
                whiteboard,
                JScrollPane.VERTICAL_SCROLLBAR_ALWAYS,
                JScrollPane.HORIZONTAL_SCROLLBAR_AS_NEEDED
        );

        boardScrollPane.setBorder(
                new LineBorder(
                        new Color(215, 215, 215)
                )
        );

        boardScrollPane.getViewport().setBackground(
                Color.WHITE
        );

        boardScrollPane.getVerticalScrollBar().setUnitIncrement(
                25
        );
        Timer resizeTimer = new Timer(120, e -> whiteboard.rebuildPlacements());
        resizeTimer.setRepeats(false);
        boardScrollPane.getViewport().addComponentListener(new ComponentAdapter() {
            @Override
            public void componentResized(ComponentEvent e) {
                resizeTimer.restart();
            }
        });

        JPanel northPart = new JPanel(
                new BorderLayout(0, 6)
        );

        northPart.setOpaque(false);

        northPart.add(headingPanel, BorderLayout.NORTH);

        northPart.add(toolbar, BorderLayout.SOUTH);

        panel.add(northPart, BorderLayout.NORTH);

        panel.add(
                boardScrollPane,
                BorderLayout.CENTER
        );

        return panel;
    }

    private void toggleWhiteboardMaximize() {

        isWhiteboardMaximized = !isWhiteboardMaximized;

        mainPanel.removeAll();

        if (isWhiteboardMaximized) {

            editorBoardSplitPane.setLeftComponent(null);
            editorBoardSplitPane.setRightComponent(null);

            mainPanel.add(whiteboardOuterPanel, BorderLayout.CENTER);

            maximizeButton.setText("RESTORE");

        } else {

            editorBoardSplitPane.setLeftComponent(codeInputPanel);
            editorBoardSplitPane.setRightComponent(whiteboardOuterPanel);
            mainPanel.add(editorBoardSplitPane, BorderLayout.CENTER);

            maximizeButton.setText("MAXIMIZE");
        }

        mainPanel.revalidate();

        mainPanel.repaint();

        whiteboard.revalidate();

        whiteboard.repaint();
    }

    // ==========================================
    // CONTROL PANEL
    // ==========================================

    private JPanel createControlPanel() {

        JPanel panel = new JPanel(
                new BorderLayout(10, 5)
        );

        panel.setBackground(
                new Color(225, 232, 241)
        );

        panel.setBorder(
                new EmptyBorder(10, 15, 10, 15)
        );

        JPanel buttons = new JPanel(
                new FlowLayout(
                        FlowLayout.CENTER,
                        10,
                        5
                )
        );

        buttons.setOpaque(false);

        startButton = createButton(
                "START",
                new Color(35, 135, 85)
        );

        pauseButton = createButton(
                "PAUSE",
                new Color(220, 150, 45)
        );

        resumeButton = createButton(
                "RESUME",
                new Color(45, 110, 190)
        );

        resetButton = createButton(
                "RESET",
                new Color(190, 70, 70)
        );

        startButton.addActionListener(
                e -> startWriting()
        );

        pauseButton.addActionListener(
                e -> pauseWriting()
        );

        resumeButton.addActionListener(
                e -> resumeWriting()
        );

        resetButton.addActionListener(
                e -> resetWriting()
        );

        buttons.add(startButton);
        buttons.add(pauseButton);
        buttons.add(resumeButton);
        buttons.add(resetButton);

        // SPEED CONTROL
        JPanel speedPanel = new JPanel(
                new FlowLayout(
                        FlowLayout.CENTER,
                        10,
                        5
                )
        );

        speedPanel.setOpaque(false);

        JLabel speedTitle = new JLabel(
                "Writing Speed:"
        );

        speedTitle.setFont(
                new Font("Arial", Font.BOLD, 13)
        );

        speedSlider = new JSlider(
                0,
                1000,
                100
        );

        speedSlider.setPreferredSize(
                new Dimension(200, 40)
        );

        speedSlider.setMajorTickSpacing(250);

        speedSlider.setMinorTickSpacing(50);

        speedSlider.setPaintTicks(true);

        speedInput = new JTextField(
                "1.00",
                6
        );

        speedLabel = new JLabel("1.00x");

        speedLabel.setFont(
                new Font("Arial", Font.BOLD, 14)
        );

        speedSlider.addChangeListener(e -> {

            writingSpeed =
                    speedSlider.getValue() / 100.0;

            updateSpeedDisplay();
        });

        speedInput.addActionListener(
                e -> updateSpeedFromInput()
        );

        speedInput.addFocusListener(
                new FocusAdapter() {

                    @Override
                    public void focusLost(FocusEvent e) {

                        updateSpeedFromInput();
                    }
                }
        );

        speedPanel.add(speedTitle);
        speedPanel.add(speedSlider);
        speedPanel.add(speedInput);
        speedPanel.add(speedLabel);

        JComboBox<HandVisualMode> handVisualBox = new JComboBox<>(HandVisualMode.values());
        handVisualBox.setSelectedItem(handVisualMode);
        handVisualBox.setToolTipText("Animation pointer");
        handVisualBox.setRenderer(new DefaultListCellRenderer() {
            @Override
            public Component getListCellRendererComponent(
                    JList<?> list,
                    Object value,
                    int index,
                    boolean isSelected,
                    boolean cellHasFocus
            ) {
                super.getListCellRendererComponent(list, value, index, isSelected, cellHasFocus);
                if (value instanceof HandVisualMode mode) {
                    setText(mode.label);
                }
                return this;
            }
        });
        handVisualBox.addActionListener(e -> {
            handVisualMode = (HandVisualMode) handVisualBox.getSelectedItem();
            whiteboard.repaint();
        });
        speedPanel.add(new JLabel("Pointer:"));
        speedPanel.add(handVisualBox);

        // PROGRESS
        JPanel progressPanel = new JPanel(
                new BorderLayout(10, 3)
        );

        progressPanel.setOpaque(false);

        progressLabel = new JLabel(
                "Ready to write"
        );

        progressBar = new JProgressBar(
                0,
                100
        );

        progressBar.setStringPainted(true);

        progressPanel.add(
                progressLabel,
                BorderLayout.NORTH
        );

        progressPanel.add(
                progressBar,
                BorderLayout.CENTER
        );

        panel.add(
                buttons,
                BorderLayout.NORTH
        );

        panel.add(
                speedPanel,
                BorderLayout.CENTER
        );

        panel.add(
                progressPanel,
                BorderLayout.SOUTH
        );

        return panel;
    }

    private JButton createButton(
            String text,
            Color color
    ) {

        JButton button = new JButton(text);

        button.setFont(
                new Font("Arial", Font.BOLD, 12)
        );

        button.setForeground(Color.WHITE);

        button.setBackground(color);

        button.setFocusPainted(false);

        button.setBorder(
                new EmptyBorder(10, 20, 10, 20)
        );

        return button;
    }

    // ==========================================
    // DRAWING TOOLBAR (shapes and images)
    // ==========================================

    private JPanel createDrawingToolbar() {

        JPanel toolbar = new JPanel();
        toolbar.setLayout(new BoxLayout(toolbar, BoxLayout.Y_AXIS));

        toolbar.setOpaque(false);

        shapeChooser = new JComboBox<>(
                new String[]{"Circle", "Rectangle", "Square", "Triangle", "Box"}
        );

        shapeChooser.setFont(
                new Font("Arial", Font.PLAIN, 12)
        );

        JButton addShapeButton = createToolButton("ADD SHAPE");

        addShapeButton.addActionListener(
                e -> addShape((String) shapeChooser.getSelectedItem())
        );

        JButton bwImageButton = createToolButton("IMAGE B&W");

        bwImageButton.addActionListener(
                e -> chooseAndDrawImage(false)
        );

        JButton animatedImageButton = createToolButton("IMAGE ANIMATED");

        animatedImageButton.addActionListener(
                e -> chooseAndDrawImage(true)
        );

        JButton clearDrawingsButton = createToolButton("CLEAR DRAWINGS");

        clearDrawingsButton.addActionListener(e -> {
            whiteboard.clearArtworks();
            progressLabel.setText("Drawings cleared");
        });

        JButton uploadImagesButton = createToolButton("UPLOAD IMAGES (COLOUR)");

        uploadImagesButton.addActionListener(
                e -> uploadMultipleImages()
        );

        addShapeButton.setIcon(new BoardIcon("SHAPE"));
        bwImageButton.setIcon(new BoardIcon("IMAGE"));
        animatedImageButton.setIcon(new BoardIcon("IMAGE"));
        uploadImagesButton.setIcon(new BoardIcon("UPLOAD"));
        clearDrawingsButton.setIcon(new BoardIcon("CLEAR"));

        // Rows so the toolbar fits beside the writing board
        JPanel shapeRow = new JPanel(new WrapLayout(FlowLayout.CENTER, 6, 0));
        shapeRow.setOpaque(false);
        shapeRow.setAlignmentX(Component.CENTER_ALIGNMENT);
        shapeRow.add(shapeChooser);
        shapeRow.add(addShapeButton);
        shapeRow.add(clearDrawingsButton);

        JPanel imageRow = new JPanel(new WrapLayout(FlowLayout.CENTER, 6, 0));
        imageRow.setOpaque(false);
        imageRow.setAlignmentX(Component.CENTER_ALIGNMENT);
        imageRow.add(bwImageButton);
        imageRow.add(animatedImageButton);
        imageRow.add(uploadImagesButton);

        // Pen tools: choose a tool, then draw or type with the mouse
        JPanel toolRow = new JPanel(new WrapLayout(FlowLayout.CENTER, 6, 0));
        toolRow.setOpaque(false);
        toolRow.setAlignmentX(Component.CENTER_ALIGNMENT);

        // Drag-out shapes, plus undo / redo / save
        JPanel shapeToolRow = new JPanel(new WrapLayout(FlowLayout.CENTER, 6, 0));
        shapeToolRow.setOpaque(false);
        shapeToolRow.setAlignmentX(Component.CENTER_ALIGNMENT);

        ButtonGroup toolGroup = new ButtonGroup();

        for (BoardTool tool : BoardTool.values()) {

            JToggleButton toolButton = new JToggleButton(tool.label, new BoardIcon(tool.label));
            toolButton.setFont(new Font("Arial", Font.BOLD, 11));
            toolButton.setFocusPainted(false);
            toolButton.setSelected(tool == activeTool);
            toolButton.setToolTipText(tool.label.toLowerCase());
            toolButton.addActionListener(e -> selectTool(tool));

            toolGroup.add(toolButton);
            (tool.isShape() ? shapeToolRow : toolRow).add(toolButton);
        }

        colourButton = createToolButton("COLOUR");
        colourButton.setOpaque(true);
        colourButton.setBackground(penColour);
        colourButton.setForeground(Color.WHITE);
        colourButton.setToolTipText("Pen, shape and fill colour");
        colourButton.addActionListener(e -> choosePenColour());
        toolRow.add(colourButton);

        JButton undoButton = createToolButton("UNDO");
        undoButton.setIcon(new BoardIcon("UNDO"));
        undoButton.setToolTipText("Undo (Ctrl+Z)");
        undoButton.addActionListener(e -> undoBoard());

        JButton redoButton = createToolButton("REDO");
        redoButton.setIcon(new BoardIcon("REDO"));
        redoButton.setToolTipText("Redo (Ctrl+Y)");
        redoButton.addActionListener(e -> redoBoard());

        JButton saveButton = createToolButton("SAVE PNG");
        saveButton.setIcon(new BoardIcon("SAVE"));
        saveButton.setToolTipText("Save the board as a picture");
        saveButton.addActionListener(e -> saveBoardAsPng());

        shapeToolRow.add(undoButton);
        shapeToolRow.add(redoButton);
        shapeToolRow.add(saveButton);

        // Keyboard shortcuts for undo and redo
        toolbar.getInputMap(JComponent.WHEN_IN_FOCUSED_WINDOW)
                .put(KeyStroke.getKeyStroke("control Z"), "undoBoard");
        toolbar.getInputMap(JComponent.WHEN_IN_FOCUSED_WINDOW)
                .put(KeyStroke.getKeyStroke("control Y"), "redoBoard");
        toolbar.getActionMap().put("undoBoard", new AbstractAction() {
            @Override
            public void actionPerformed(ActionEvent e) {
                undoBoard();
            }
        });
        toolbar.getActionMap().put("redoBoard", new AbstractAction() {
            @Override
            public void actionPerformed(ActionEvent e) {
                redoBoard();
            }
        });

        // Pen width, text font and text size, then Word-style bold / italic / underline
        JPanel styleRow = new JPanel(new WrapLayout(FlowLayout.CENTER, 6, 0));
        styleRow.setOpaque(false);
        styleRow.setAlignmentX(Component.CENTER_ALIGNMENT);

        JComboBox<Integer> widthBox = new JComboBox<>(new Integer[]{1, 2, 3, 4, 6, 8, 12, 16});
        widthBox.setSelectedItem(penWidth);
        widthBox.addActionListener(e -> penWidth = (Integer) widthBox.getSelectedItem());

        JComboBox<String> fontBox = new JComboBox<>(
                new String[]{"Arial", "Segoe Print", "Consolas", "Serif", "Monospaced", "Comic Sans MS"}
        );
        fontBox.setSelectedItem(textFontName);
        fontBox.addActionListener(e -> textFontName = (String) fontBox.getSelectedItem());

        JComboBox<Integer> sizeBox = new JComboBox<>(new Integer[]{10, 12, 14, 18, 24, 32, 40, 48, 64, 72});
        sizeBox.setSelectedItem(textFontSize);
        sizeBox.addActionListener(e -> textFontSize = (Integer) sizeBox.getSelectedItem());

        styleRow.add(new JLabel("Pen width:"));
        styleRow.add(widthBox);
        styleRow.add(new JLabel("Text font:"));
        styleRow.add(fontBox);
        styleRow.add(new JLabel("Size:"));
        styleRow.add(sizeBox);

        JToggleButton boldButton = new JToggleButton(new BoardIcon("BOLD"));
        boldButton.setToolTipText("Bold text");
        boldButton.addActionListener(e -> textBold = boldButton.isSelected());

        JToggleButton italicButton = new JToggleButton(new BoardIcon("ITALIC"));
        italicButton.setToolTipText("Italic text");
        italicButton.addActionListener(e -> textItalic = italicButton.isSelected());

        JToggleButton underlineButton = new JToggleButton(new BoardIcon("UNDERLINE"));
        underlineButton.setToolTipText("Underline text");
        underlineButton.addActionListener(e -> textUnderline = underlineButton.isSelected());

        styleRow.add(boldButton);
        styleRow.add(italicButton);
        styleRow.add(underlineButton);

        // Photoshop-style opacity for the pen, highlighter and shapes
        JSlider opacitySlider = new JSlider(10, 100, penOpacity);
        opacitySlider.setPreferredSize(new Dimension(110, 28));
        opacitySlider.setToolTipText("Opacity");
        opacitySlider.setOpaque(false);
        opacitySlider.addChangeListener(e -> penOpacity = opacitySlider.getValue());

        styleRow.add(new JLabel("Opacity:"));
        styleRow.add(opacitySlider);

        // Canva-style text presets: one click sets size and weight
        JComboBox<String> presetBox = new JComboBox<>(
                new String[]{"Text preset", "Heading", "Subheading", "Body", "Caption"}
        );
        presetBox.addActionListener(e -> {
            switch ((String) presetBox.getSelectedItem()) {
                case "Heading" -> applyTextPreset(48, true);
                case "Subheading" -> applyTextPreset(32, true);
                case "Body" -> applyTextPreset(24, false);
                case "Caption" -> applyTextPreset(16, false);
                default -> {
                    // placeholder item
                }
            }
        });
        styleRow.add(presetBox);

        toolbar.add(shapeRow);
        toolbar.add(imageRow);
        toolbar.add(toolRow);
        toolbar.add(shapeToolRow);
        toolbar.add(styleRow);

        return toolbar;
    }

    private void selectTool(BoardTool tool) {

        activeTool = tool;

        whiteboard.setCursor(Cursor.getPredefinedCursor(
                tool == BoardTool.POINTER ? Cursor.DEFAULT_CURSOR : Cursor.CROSSHAIR_CURSOR
        ));

        progressLabel.setText("Tool: " + tool.label);
    }

    private void choosePenColour() {

        Color chosen = JColorChooser.showDialog(this, "Choose pen / fill colour", penColour);

        if (chosen != null) {
            penColour = chosen;
            colourButton.setBackground(chosen);
        }
    }

    // Dropdown menus: File, Edit, Tools, Insert and View. They call the same actions as the toolbar buttons.
    private JMenuBar createBoardMenuBar() {

        JMenuBar bar = new JMenuBar();
        bar.setOpaque(false);
        bar.setBorder(null);

        JMenu file = new JMenu("File");
        file.add(menuItem("Save board as PNG", e -> saveBoardAsPng()));

        JMenu edit = new JMenu("Edit");
        edit.add(menuItem("Undo (Ctrl+Z)", e -> undoBoard()));
        edit.add(menuItem("Redo (Ctrl+Y)", e -> redoBoard()));
        edit.addSeparator();
        edit.add(menuItem("Clear drawings", e -> {
            whiteboard.clearArtworks();
            progressLabel.setText("Drawings cleared");
        }));

        JMenu tools = new JMenu("Tools");
        for (BoardTool tool : BoardTool.values()) {
            tools.add(menuItem(tool.label, e -> selectTool(tool)));
        }
        tools.addSeparator();
        tools.add(menuItem("Choose colour...", e -> choosePenColour()));

        JMenu insert = new JMenu("Insert");
        insert.add(menuItem("Add shape", e -> addShape((String) shapeChooser.getSelectedItem())));
        insert.add(menuItem("Image (black and white)", e -> chooseAndDrawImage(false)));
        insert.add(menuItem("Image (animated sketch)", e -> chooseAndDrawImage(true)));
        insert.add(menuItem("Upload images (colour)", e -> uploadMultipleImages()));
        insert.add(menuItem("Upload text / PDF / Word", e -> uploadTextFile()));

        JMenu view = new JMenu("View");
        view.add(menuItem("Hide / show tools", e -> toggleTools()));
        view.addSeparator();
        for (int percent : new int[]{50, 100, 150, 200}) {
            view.add(menuItem("Board size " + percent + "%", e -> setBoardZoom(percent / 100.0)));
        }

        bar.add(file);
        bar.add(edit);
        bar.add(tools);
        bar.add(insert);
        bar.add(view);

        return bar;
    }

    private JMenuItem menuItem(String text, java.awt.event.ActionListener listener) {

        JMenuItem item = new JMenuItem(text);
        item.addActionListener(listener);
        return item;
    }

    // Makes the whole board bigger or smaller (1.0 = 100%)
    private void setBoardZoom(double zoom) {

        boardZoom = Math.max(0.25, Math.min(3.0, zoom));

        whiteboard.setZoom(boardZoom);

        progressLabel.setText(String.format("Board size %.0f%%", boardZoom * 100));
    }

    // Shows or hides the tool rows under the board heading
    private void toggleTools() {

        boolean show = !toolsPanel.isVisible();

        toolsPanel.setVisible(show);
        toggleToolsButton.setText(show ? "HIDE TOOLS" : "SHOW TOOLS");

        toolsPanel.revalidate();
        toolsPanel.repaint();
    }

    private void applyTextPreset(int size, boolean bold) {

        textFontSize = size;
        textBold = bold;
        progressLabel.setText("Text preset: size " + size + (bold ? ", bold" : ""));
    }

    // Pen colour with the chosen opacity applied
    private Color currentInkColour() {

        if (penOpacity >= 100) {
            return penColour;
        }

        return new Color(penColour.getRed(), penColour.getGreen(), penColour.getBlue(),
                (int) Math.round(255 * penOpacity / 100.0));
    }

    private void undoBoard() {
        progressLabel.setText(whiteboard.undo() ? "Undo" : "Nothing to undo");
    }

    private void redoBoard() {
        progressLabel.setText(whiteboard.redo() ? "Redo" : "Nothing to redo");
    }

    private static class WrapLayout extends FlowLayout {

        WrapLayout(int alignment, int hgap, int vgap) {
            super(alignment, hgap, vgap);
        }

        @Override
        public Dimension preferredLayoutSize(Container target) {
            return layoutSize(target, true);
        }

        @Override
        public Dimension minimumLayoutSize(Container target) {
            Dimension size = layoutSize(target, false);
            size.width -= getHgap() + 1;
            return size;
        }

        private Dimension layoutSize(Container target, boolean preferred) {
            synchronized (target.getTreeLock()) {
                int availableWidth = target.getWidth();
                if (availableWidth <= 0 && target.getParent() != null) {
                    availableWidth = target.getParent().getWidth();
                }

                Insets insets = target.getInsets();
                int maxRowWidth = availableWidth > 0
                        ? availableWidth - insets.left - insets.right - getHgap() * 2
                        : Integer.MAX_VALUE;
                int rowWidth = 0;
                int rowHeight = 0;
                int totalWidth = 0;
                int totalHeight = 0;

                for (Component component : target.getComponents()) {
                    if (!component.isVisible()) {
                        continue;
                    }

                    Dimension size = preferred
                            ? component.getPreferredSize()
                            : component.getMinimumSize();
                    int nextWidth = rowWidth == 0 ? size.width : rowWidth + getHgap() + size.width;
                    if (rowWidth > 0 && nextWidth > maxRowWidth) {
                        totalWidth = Math.max(totalWidth, rowWidth);
                        totalHeight += rowHeight + getVgap();
                        rowWidth = 0;
                        rowHeight = 0;
                    }

                    if (rowWidth > 0) {
                        rowWidth += getHgap();
                    }
                    rowWidth += size.width;
                    rowHeight = Math.max(rowHeight, size.height);
                }

                totalWidth = Math.max(totalWidth, rowWidth);
                if (rowHeight > 0) {
                    totalHeight += rowHeight;
                }

                return new Dimension(
                        totalWidth + insets.left + insets.right + getHgap() * 2,
                        totalHeight + insets.top + insets.bottom
                );
            }
        }
    }

    // Saves the digital board (ink, fills, text and drawn shapes) as a PNG picture
    private void saveBoardAsPng() {

        JFileChooser chooser = new JFileChooser();

        chooser.setDialogTitle("Save the board as PNG");
        chooser.setSelectedFile(new File("whiteboard.png"));

        if (chooser.showSaveDialog(this) != JFileChooser.APPROVE_OPTION) {
            return;
        }

        File file = chooser.getSelectedFile();

        if (!file.getName().toLowerCase().endsWith(".png")) {
            file = new File(file.getParentFile(), file.getName() + ".png");
        }

        Dimension size = whiteboard.getPreferredSize();

        BufferedImage image = new BufferedImage(
                Math.max(1, size.width), Math.max(1, size.height), BufferedImage.TYPE_INT_RGB
        );

        Graphics2D g = image.createGraphics();

        g.setColor(Color.WHITE);
        g.fillRect(0, 0, image.getWidth(), image.getHeight());

        whiteboard.paint(g);

        g.dispose();

        try {
            ImageIO.write(image, "png", file);
            progressLabel.setText("Saved " + file.getName());
        } catch (IOException ex) {
            JOptionPane.showMessageDialog(
                    this, "Could not save: " + ex.getMessage(), "Save failed", JOptionPane.ERROR_MESSAGE
            );
        }
    }

    // Small icons drawn with Java2D, so the toolbar needs no image files
    private static class BoardIcon implements Icon {

        private final String kind;

        BoardIcon(String kind) {
            this.kind = kind;
        }

        @Override
        public int getIconWidth() {
            return 22;
        }

        @Override
        public int getIconHeight() {
            return 22;
        }

        @Override
        public void paintIcon(Component c, Graphics g, int x, int y) {

            Graphics2D g2 = (Graphics2D) g.create();

            try {
                g2.translate(x, y);
                g2.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
                g2.setColor(new Color(40, 40, 40));
                g2.setStroke(new BasicStroke(2f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));

                if (kind.equals("REDO")) {
                    // Undo arrow mirrored left-to-right
                    g2.translate(22, 0);
                    g2.scale(-1, 1);
                    paintKind(g2, "UNDO");
                } else {
                    paintKind(g2, kind);
                }

            } finally {
                g2.dispose();
            }
        }

        private void paintKind(Graphics2D g2, String k) {

            switch (k) {

                case "PEN" -> {
                    g2.draw(new Line2D.Double(4, 18, 15, 7));
                    g2.draw(new Line2D.Double(15, 7, 19, 3));
                }

                case "ERASER" -> {
                    g2.rotate(-Math.PI / 4, 11, 11);
                    g2.draw(new Rectangle2D.Double(4, 7, 14, 8));
                    g2.draw(new Line2D.Double(12, 7, 12, 15));
                }

                case "FILL" -> {
                    g2.draw(new RoundRectangle2D.Double(4, 8, 13, 10, 3, 3));
                    g2.draw(new Arc2D.Double(7, 3, 8, 8, 0, 180, Arc2D.OPEN));
                    g2.fill(new Ellipse2D.Double(17, 14, 4, 5));
                }

                case "TEXT" -> {
                    g2.setFont(new Font("Serif", Font.BOLD, 18));
                    g2.drawString("T", 5, 18);
                }

                case "LINE" -> g2.draw(new Line2D.Double(3, 19, 19, 3));

                case "ARROW" -> {
                    g2.draw(new Line2D.Double(3, 19, 18, 4));
                    g2.draw(new Line2D.Double(18, 4, 11, 4));
                    g2.draw(new Line2D.Double(18, 4, 18, 11));
                }

                case "RECT" -> g2.draw(new Rectangle2D.Double(3, 6, 16, 11));

                case "ELLIPSE" -> g2.draw(new Ellipse2D.Double(2, 5, 18, 12));

                case "HIGHLIGHT" -> {
                    g2.setColor(new Color(255, 214, 0, 150));
                    g2.fill(new Rectangle2D.Double(3, 8, 16, 9));
                    g2.setColor(new Color(40, 40, 40));
                    g2.draw(new Line2D.Double(3, 19, 19, 19));
                }

                case "SCROLL" -> {
                    Path2D arrow = new Path2D.Double();
                    arrow.moveTo(5, 3);
                    arrow.lineTo(5, 18);
                    arrow.lineTo(9, 14);
                    arrow.lineTo(12, 20);
                    arrow.lineTo(14, 19);
                    arrow.lineTo(11, 13);
                    arrow.lineTo(17, 13);
                    arrow.closePath();
                    g2.setColor(Color.WHITE);
                    g2.fill(arrow);
                    g2.setColor(new Color(40, 40, 40));
                    g2.draw(arrow);
                }

                case "UNDO" -> {
                    g2.draw(new Arc2D.Double(4, 6, 14, 12, 0, 270, Arc2D.OPEN));
                    g2.draw(new Line2D.Double(4, 6, 1, 9));
                    g2.draw(new Line2D.Double(4, 6, 8, 5));
                }

                case "SAVE" -> {
                    g2.draw(new Rectangle2D.Double(4, 3, 14, 16));
                    g2.draw(new Rectangle2D.Double(7, 3, 8, 6));
                    g2.draw(new Rectangle2D.Double(7, 13, 8, 6));
                }

                case "CLEAR" -> {
                    g2.draw(new Line2D.Double(4, 6, 18, 6));
                    g2.draw(new Line2D.Double(9, 3, 13, 3));
                    g2.draw(new Rectangle2D.Double(6, 8, 10, 11));
                }

                case "BOLD" -> {
                    g2.setFont(new Font("Arial", Font.BOLD, 17));
                    g2.drawString("B", 5, 18);
                }

                case "ITALIC" -> {
                    g2.setFont(new Font("Serif", Font.ITALIC | Font.BOLD, 17));
                    g2.drawString("I", 8, 18);
                }

                case "UNDERLINE" -> {
                    g2.setFont(new Font("Arial", Font.BOLD, 17));
                    g2.drawString("U", 5, 16);
                    g2.draw(new Line2D.Double(4, 19, 18, 19));
                }

                case "SHAPE" -> {
                    g2.draw(new Ellipse2D.Double(2, 2, 10, 10));
                    g2.draw(new Rectangle2D.Double(10, 10, 10, 10));
                }

                case "IMAGE" -> {
                    g2.draw(new Rectangle2D.Double(2, 4, 18, 14));
                    g2.fill(new Ellipse2D.Double(13, 6, 3, 3));
                    Path2D hill = new Path2D.Double();
                    hill.moveTo(4, 16);
                    hill.lineTo(9, 10);
                    hill.lineTo(14, 16);
                    g2.draw(hill);
                }

                case "UPLOAD" -> {
                    g2.draw(new Line2D.Double(11, 15, 11, 3));
                    g2.draw(new Line2D.Double(11, 3, 6, 8));
                    g2.draw(new Line2D.Double(11, 3, 16, 8));
                    g2.draw(new Line2D.Double(3, 19, 19, 19));
                }

                default -> g2.fill(new Ellipse2D.Double(6, 6, 10, 10));
            }
        }
    }

    private JButton createToolButton(String text) {

        JButton button = new JButton(text);

        button.setFont(
                new Font("Arial", Font.BOLD, 11)
        );

        button.setFocusPainted(false);

        return button;
    }

    private void addShape(String shape) {

        whiteboard.addArtwork(
                buildShapeStrokes(shape),
                BLACK,
                2.4f
        );

        startArtworkTimer("Drawing " + shape.toLowerCase());
    }

    private void chooseAndDrawImage(boolean animated) {

        JFileChooser chooser = new JFileChooser();

        chooser.setDialogTitle(
                animated
                        ? "Choose an image to draw as an animated sketch"
                        : "Choose an image to draw in black and white"
        );

        chooser.setFileFilter(
                new FileNameExtensionFilter(
                        "Images (png, jpg, jpeg, gif, bmp)",
                        "png", "jpg", "jpeg", "gif", "bmp"
                )
        );

        if (chooser.showOpenDialog(this) != JFileChooser.APPROVE_OPTION) {
            return;
        }

        File file = chooser.getSelectedFile();

        try {

            BufferedImage image = ImageIO.read(file);

            if (image == null) {
                throw new IOException("Unsupported image format.");
            }

            List<List<Point2DDouble>> strokes = animated
                    ? traceImageEdges(image)
                    : hatchDarkAreas(image);

            if (strokes.isEmpty()) {

                JOptionPane.showMessageDialog(
                        this,
                        "No drawable detail was found in " + file.getName() + "."
                );

                return;
            }

            whiteboard.addArtwork(
                    strokes,
                    animated ? BLUE : BLACK,
                    animated ? 1.5f : 2.4f
            );

            startArtworkTimer("Drawing " + file.getName());

        } catch (IOException ex) {

            JOptionPane.showMessageDialog(
                    this,
                    "Could not open " + file.getName() + ":\n" + ex.getMessage(),
                    "Image failed",
                    JOptionPane.ERROR_MESSAGE
            );
        }
    }

    // Several images at once: each is sketched with the hand, then coloured pixel by pixel
    private void uploadMultipleImages() {

        JFileChooser chooser = new JFileChooser();

        chooser.setDialogTitle("Select up to " + MAX_IMAGE_UPLOAD + " images");

        chooser.setMultiSelectionEnabled(true);

        chooser.setFileFilter(
                new FileNameExtensionFilter(
                        "Images (png, jpg, jpeg, gif, bmp)",
                        "png", "jpg", "jpeg", "gif", "bmp"
                )
        );

        if (chooser.showOpenDialog(this) != JFileChooser.APPROVE_OPTION) {
            return;
        }

        File[] files = chooser.getSelectedFiles();

        if (files.length > MAX_IMAGE_UPLOAD) {

            JOptionPane.showMessageDialog(
                    this,
                    "You selected " + files.length + " images. The maximum is " + MAX_IMAGE_UPLOAD + ".",
                    "Too many images",
                    JOptionPane.WARNING_MESSAGE
            );

            return;
        }

        List<String> skipped = new ArrayList<>();

        int added = 0;

        for (File file : files) {

            try {

                BufferedImage image = ImageIO.read(file);

                if (image == null) {
                    skipped.add(file.getName());
                    continue;
                }

                int[] size = imageGridSize(image);

                List<List<Point2DDouble>> sketch = traceImageEdges(image);

                if (sketch.isEmpty()) {
                    // Flat picture: outline its frame so something is still drawn first
                    sketch = List.of(rectangleOutline(0, 0, size[0] * IMAGE_CELL, size[1] * IMAGE_CELL));
                }

                BufferedImage colour = colourGrid(image, size[0], size[1]);

                int[] fillOrder = regionFillOrder(colour);

                whiteboard.addArtwork(sketch, BLACK, 1.5f, colour, size[0], size[1], fillOrder);

                added++;

            } catch (IOException ex) {
                skipped.add(file.getName());
            }
        }

        if (added > 0) {
            startArtworkTimer("Drawing " + added + " image(s) with colour");
        }

        if (!skipped.isEmpty()) {

            JOptionPane.showMessageDialog(
                    this,
                    "Could not read: " + String.join(", ", skipped),
                    "Some images were skipped",
                    JOptionPane.WARNING_MESSAGE
            );
        }
    }

    // Starts the shared animation timer for shapes/images. Text stays paused if the user paused it.
    private void startArtworkTimer(String message) {

        if (isPaused) {

            progressLabel.setText(message + " (queued, press RESUME)");

            return;
        }

        progressLabel.setText(message);

        if (!timer.isRunning()) {

            lastTickTime = System.nanoTime();

            timer.start();
        }
    }

    private void animateArtwork(Artwork artwork) {

        long now = System.nanoTime();

        double elapsed = Math.min(
                (now - lastTickTime) / 1_000_000_000.0,
                0.1
        );

        lastTickTime = now;

        if (writingSpeed <= 0) {

            progressLabel.setText("Drawing stopped: speed is 0.00x");

            return;
        }

        whiteboard.advanceArtwork(
                artwork,
                elapsed * writingSpeed * ARTWORK_SPEED_PX_PER_SEC
        );

        if (
                artwork.isComplete() &&
                        !isPlaying &&
                        whiteboard.nextIncompleteArtwork() == null
        ) {
            progressLabel.setText("Drawing completed!");
        }
    }

    // ==========================================
    // UPLOAD TEXT DOCUMENTS (txt, pdf, docx, doc)
    // ==========================================

    private void uploadTextFile() {

        JFileChooser chooser = new JFileChooser();

        chooser.setDialogTitle("Upload a document to write on the whiteboard");

        chooser.setFileFilter(
                new FileNameExtensionFilter(
                        "Documents (txt, pdf, docx, doc, java)",
                        "txt", "pdf", "docx", "doc", "java", "md"
                )
        );

        if (chooser.showOpenDialog(this) != JFileChooser.APPROVE_OPTION) {
            return;
        }

        File file = chooser.getSelectedFile();

        try {

            String text = extractDocumentText(file.toPath())
                    .replace("\r", "");

            if (text.isBlank()) {

                JOptionPane.showMessageDialog(
                        this,
                        "No readable text was found in " + file.getName() + "."
                );

                return;
            }

            codeInput.setText(text);

            codeInput.setCaretPosition(0);

            // Write the uploaded text on the whiteboard
            startWriting();

        } catch (Exception ex) {

            JOptionPane.showMessageDialog(
                    this,
                    "Could not read " + file.getName() + ":\n" + ex.getMessage(),
                    "Upload failed",
                    JOptionPane.ERROR_MESSAGE
            );
        }
    }

    private static String extractDocumentText(Path path) throws Exception {

        String name = path.getFileName().toString().toLowerCase();

        if (name.endsWith(".pdf")) {
            return extractPdfText(path.toFile());
        }

        if (name.endsWith(".docx")) {
            return extractDocxText(path.toFile());
        }

        if (name.endsWith(".doc")) {
            return extractDocText(path.toFile());
        }

        try {
            return Files.readString(path, StandardCharsets.UTF_8);
        } catch (MalformedInputException ex) {
            return Files.readString(path, StandardCharsets.ISO_8859_1);
        }
    }

    // .docx is a zip file; the text lives in word/document.xml. No extra library needed.
    private static String extractDocxText(File file) throws Exception {

        try (ZipFile zip = new ZipFile(file)) {

            ZipEntry entry = zip.getEntry("word/document.xml");

            if (entry == null) {
                throw new IOException("word/document.xml not found. This is not a valid .docx file.");
            }

            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();

            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);

            Document xml = factory.newDocumentBuilder().parse(zip.getInputStream(entry));

            NodeList paragraphs = xml.getElementsByTagName("w:p");

            StringBuilder text = new StringBuilder();

            for (int i = 0; i < paragraphs.getLength(); i++) {

                NodeList runs = ((Element) paragraphs.item(i)).getElementsByTagName("w:t");

                for (int j = 0; j < runs.getLength(); j++) {
                    text.append(runs.item(j).getTextContent());
                }

                text.append('\n');
            }

            return text.toString();
        }
    }

    // PDF text needs Apache PDFBox. It is loaded by reflection, so the app still compiles without it.
    private static String extractPdfText(File file) throws Exception {

        final Object document;

        try {

            Method load;

            try {
                // PDFBox 3.x
                load = Class.forName("org.apache.pdfbox.Loader").getMethod("loadPDF", File.class);
            } catch (ClassNotFoundException | NoSuchMethodException e) {
                // PDFBox 2.x
                load = Class.forName("org.apache.pdfbox.pdmodel.PDDocument").getMethod("load", File.class);
            }

            document = load.invoke(null, file);

        } catch (ClassNotFoundException | NoSuchMethodException e) {
            throw new IOException(
                    "PDF reading needs the Apache PDFBox library on the classpath (pdfbox-app-*.jar).", e
            );
        }

        try {

            Class<?> stripperClass = Class.forName("org.apache.pdfbox.text.PDFTextStripper");

            Object stripper = stripperClass.getDeclaredConstructor().newInstance();

            Method getText = stripperClass.getMethod(
                    "getText",
                    Class.forName("org.apache.pdfbox.pdmodel.PDDocument")
            );

            return (String) getText.invoke(stripper, document);

        } finally {
            ((java.io.Closeable) document).close();
        }
    }

    // Legacy .doc (binary Word). Needs Apache POI (poi-scratchpad) on the classpath; .docx needs nothing.
    private static String extractDocText(File file) throws Exception {

        Class<?> extractorClass;

        try {
            extractorClass = Class.forName("org.apache.poi.hwpf.extractor.WordExtractor");
        } catch (ClassNotFoundException e) {
            throw new IOException(
                    "Reading .doc needs Apache POI (poi-scratchpad jar) on the classpath. Or save the file as .docx.", e
            );
        }

        try (InputStream in = new FileInputStream(file)) {

            Object extractor = extractorClass.getConstructor(InputStream.class).newInstance(in);

            return (String) extractorClass.getMethod("getText").invoke(extractor);
        }
    }

    // ==========================================
    // SPEED INPUT
    // ==========================================

    private void updateSpeedFromInput() {

        try {

            double value = Double.parseDouble(
                    speedInput.getText().trim()
            );

            if (
                    Double.isNaN(value) ||
                            Double.isInfinite(value) ||
                            value < 0 ||
                            value > 10
            ) {

                JOptionPane.showMessageDialog(
                        this,
                        "Speed must be between 0.00 and 10.00."
                );

                updateSpeedDisplay();

                return;
            }

            writingSpeed = value;

            speedSlider.setValue(
                    (int) Math.round(value * 100)
            );

            updateSpeedDisplay();

        } catch (NumberFormatException ex) {

            JOptionPane.showMessageDialog(
                    this,
                    "Enter a valid decimal speed."
            );

            updateSpeedDisplay();
        }
    }

    private void updateSpeedDisplay() {

        speedLabel.setText(
                String.format(
                        "%.2fx",
                        writingSpeed
                )
        );

        speedInput.setText(
                String.format(
                        "%.2f",
                        writingSpeed
                )
        );
    }

    // ==========================================
    // LOAD CODE
    // ==========================================

    private void loadCode() {

        timer.stop();

        code = codeInput.getText()
                .replace("\r", "")
                .replace("\t", "    ");

        writtenCharacters = 0;

        writingCursor = 0.0;

        penPauseRemaining = 0.0;

        isPlaying = false;

        isPaused = false;

        whiteboard.setCode(code);

        progressBar.setValue(0);

        progressLabel.setText(
                "Code loaded successfully"
        );

        boardScrollPane.getViewport().setViewPosition(
                new Point(0, 0)
        );

        updateButtons();
    }

    // ==========================================
    // START WRITING
    // ==========================================

    private void startWriting() {

        loadCode();

        if (code.trim().isEmpty() && whiteboard.nextIncompleteArtwork() == null) {

            JOptionPane.showMessageDialog(
                    this,
                    "Please enter code or text first."
            );

            return;
        }

        isPlaying = true;

        isPaused = false;

        lastTickTime = System.nanoTime();

        timer.start();

        updateButtons();
    }

    // ==========================================
    // ANIMATION ENGINE
    // ==========================================

    private void animateWriting() {

        // Shapes and images are drawn first, one at a time, before any text continues
        Artwork artwork = whiteboard.nextIncompleteArtwork();

        if (artwork != null) {

            animateArtwork(artwork);

            return;
        }

        // Only artwork was queued and it has finished; text is not being written
        if (!isPlaying) {

            timer.stop();

            updateButtons();

            return;
        }

        if (code.isEmpty() || writingCursor >= code.length()) {

            writtenCharacters = code.length();

            completeWriting();

            return;
        }

        if (writingSpeed <= 0) {

            progressLabel.setText(
                    "Writing stopped: speed is 0.00x"
            );

            return;
        }

        long currentTime = System.nanoTime();

        double elapsedTime =
                (currentTime - lastTickTime)
                        / 1_000_000_000.0;

        lastTickTime = currentTime;

        elapsedTime = Math.min(
                elapsedTime,
                0.1
        );

        if (penPauseRemaining > 0.0) {

            penPauseRemaining -= elapsedTime * Math.max(0.35, writingSpeed);

            whiteboard.repaint();

            return;
        }

        int currentIndex = Math.min(
                (int) Math.floor(writingCursor),
                code.length() - 1
        );

        char currentChar = code.charAt(currentIndex);

        double speedFactor = 1.0;

        if (currentChar == ' ') {
            speedFactor = 3.2;
        } else if (currentChar == '\n') {
            speedFactor = 2.8;
        }

        double charsPerSecond = writingSpeed * 3.4 * speedFactor;

        double prevCursor = writingCursor;

        writingCursor = Math.min(
                code.length(),
                writingCursor + charsPerSecond * elapsedTime
        );

        int prevIndex = (int) Math.floor(prevCursor);
        int newIndex = (int) Math.floor(writingCursor);

        if (newIndex > prevIndex && newIndex < code.length()) {

            char finishedChar = code.charAt(prevIndex);

            if (finishedChar == '\n') {
                penPauseRemaining = 0.14;
            } else if (finishedChar == ' ') {
                penPauseRemaining = 0.03;
            } else if (!Character.isWhitespace(finishedChar)) {
                penPauseRemaining = 0.045;
            }
        }

        writtenCharacters = (int) Math.floor(writingCursor);

        whiteboard.setStrokeProgress(writingCursor);

        int percentage = (int) Math.round(
                writingCursor * 100.0 / code.length()
        );

        progressBar.setValue(percentage);

        progressLabel.setText(
                "Writing: " +
                        Math.min(code.length(), writtenCharacters + 1) +
                        " / " +
                        code.length() +
                        " characters"
        );

        if (writingCursor >= code.length()) {

            writtenCharacters = code.length();

            whiteboard.setStrokeProgress(code.length());

            completeWriting();
        }
    }

    // ==========================================
    // COMPLETE WRITING
    // ==========================================

    private void completeWriting() {

        timer.stop();

        isPlaying = false;

        isPaused = false;

        progressBar.setValue(100);

        progressLabel.setText(
                "Writing completed!"
        );

        updateButtons();
    }

    // ==========================================
    // PAUSE
    // ==========================================

    private void pauseWriting() {

        if (timer.isRunning()) {

            timer.stop();

            isPaused = true;

            isPlaying = false;

            progressLabel.setText(
                    "Writing paused"
            );

            updateButtons();
        }
    }

    // ==========================================
    // RESUME
    // ==========================================

    private void resumeWriting() {

        if (
                isPaused &&
                        (
                                (!code.isEmpty() && writingCursor < code.length()) ||
                                        whiteboard.nextIncompleteArtwork() != null
                        )
        ) {

            isPaused = false;

            isPlaying = true;

            lastTickTime = System.nanoTime();

            timer.start();

            progressLabel.setText(
                    "Writing resumed"
            );

            updateButtons();
        }
    }

    // ==========================================
    // RESET
    // ==========================================

    private void resetWriting() {

        timer.stop();

        writtenCharacters = 0;

        writingCursor = 0.0;

        penPauseRemaining = 0.0;

        isPlaying = false;

        isPaused = false;

        whiteboard.setStrokeProgress(0.0);

        progressBar.setValue(0);

        progressLabel.setText(
                "Ready to write"
        );

        boardScrollPane.getViewport().setViewPosition(
                new Point(0, 0)
        );

        updateButtons();
    }

    // ==========================================
    // BUTTON STATES
    // ==========================================

    private void updateButtons() {

        startButton.setEnabled(!isPlaying);

        pauseButton.setEnabled(isPlaying);

        resumeButton.setEnabled(isPaused);

        resetButton.setEnabled(true);
    }

    // ==========================================
    // LAYOUT GEOMETRY FOR CHARACTERS
    // ==========================================

    // codeIndex = position of this character inside the whole code string (newlines included)
    private record GlyphPlacement(char ch, int x, int baselineY, int width, Color color, int codeIndex) {
    }

    // ==========================================
    // WHITEBOARD PANEL
    // ==========================================

    private class WhiteboardPanel extends JPanel {

        private String boardCode = "";

        private double strokeProgress = 0.0;

        private int totalLines = 1;

        private int lineHeight;

        private int ascent;

        private int glyphHeight;

        private final List<GlyphPlacement> placements = new ArrayList<>();

        // Bottom of the written text (after wrapping); shapes and images are placed below it
        private int textBottomY = TOP_MARGIN;

        // Shapes and images, drawn in the order they were added
        private final List<Artwork> artworks = new ArrayList<>();

        // Digital board layers: fillLayer sits under the text, inkLayer (pen and eraser) sits over it
        private BufferedImage fillLayer;
        private BufferedImage inkLayer;

        // Text typed with the TEXT tool
        private final List<TextItem> textItems = new ArrayList<>();

        private Point2DDouble lastInkPoint;

        // Shape being dragged out (line, arrow, rectangle, ellipse)
        private BoardTool shapeTool;
        private Point2DDouble shapeStart;
        private Point2DDouble shapeEnd;

        // Undo / redo history of the digital board (ink, fill and text)
        private record BoardSnapshot(BufferedImage ink, BufferedImage fill, List<TextItem> texts) {
        }

        private static final int UNDO_LIMIT = 20;

        private final Deque<BoardSnapshot> undoStack = new ArrayDeque<>();
        private final Deque<BoardSnapshot> redoStack = new ArrayDeque<>();

        // Call before changing the board, so the change can be undone
        private void rememberState() {

            undoStack.push(captureState());

            while (undoStack.size() > UNDO_LIMIT) {
                undoStack.removeLast();
            }

            redoStack.clear();
        }

        private BoardSnapshot captureState() {
            return new BoardSnapshot(copyImage(inkLayer), copyImage(fillLayer), new ArrayList<>(textItems));
        }

        boolean undo() {

            if (undoStack.isEmpty()) {
                return false;
            }

            redoStack.push(captureState());
            restoreState(undoStack.pop());
            return true;
        }

        boolean redo() {

            if (redoStack.isEmpty()) {
                return false;
            }

            undoStack.push(captureState());
            restoreState(redoStack.pop());
            return true;
        }

        private void restoreState(BoardSnapshot state) {

            inkLayer = copyImage(state.ink());
            fillLayer = copyImage(state.fill());

            textItems.clear();
            textItems.addAll(state.texts());

            repaint();
        }

        private BufferedImage copyImage(BufferedImage source) {

            if (source == null) {
                return null;
            }

            BufferedImage copy = new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_ARGB);

            Graphics2D g = copy.createGraphics();
            g.drawImage(source, 0, 0, null);
            g.dispose();

            return copy;
        }

        // Draws a line, arrow, rectangle or ellipse from a to b (used for the live preview and the final shape)
        private void paintShape(Graphics2D g, BoardTool tool, Point2DDouble a, Point2DDouble b, Color colour, float width) {

            g.setColor(colour);
            g.setStroke(new BasicStroke(width, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));

            double x1 = a.x;
            double y1 = a.y;
            double x2 = b.x;
            double y2 = b.y;

            switch (tool) {

                case LINE -> g.draw(new Line2D.Double(x1, y1, x2, y2));

                case ARROW -> {
                    g.draw(new Line2D.Double(x1, y1, x2, y2));

                    double angle = Math.atan2(y2 - y1, x2 - x1);
                    double head = 14 + width * 2;

                    for (double side : new double[]{angle + 2.6, angle - 2.6}) {
                        g.draw(new Line2D.Double(x2, y2,
                                x2 + head * Math.cos(side), y2 + head * Math.sin(side)));
                    }
                }

                case RECT -> g.draw(new Rectangle2D.Double(
                        Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)));

                case ELLIPSE -> g.draw(new Ellipse2D.Double(
                        Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1)));

                default -> {
                    // not a shape tool
                }
            }
        }

        // Places the dragged shape on the ink layer, so fills stop at it
        private void finishShape() {

            if (shapeTool != null && shapeStart != null && shapeEnd != null) {

                ensureLayers();

                Graphics2D g = inkLayer.createGraphics();

                g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

                paintShape(g, shapeTool, shapeStart, shapeEnd, currentInkColour(), penWidth);

                g.dispose();
            }

            shapeTool = null;
            shapeStart = null;
            shapeEnd = null;

            repaint();
        }

        WhiteboardPanel() {

            setBackground(Color.WHITE);

            setOpaque(true);

            setFont(WRITING_FONT);

            setDoubleBuffered(true);

            installBoardMouseHandling();
        }

        void setCode(String code) {

            boardCode = code;

            strokeProgress = 0.0;

            totalLines = 1;

            for (int i = 0; i < code.length(); i++) {
                if (code.charAt(i) == '\n') {
                    totalLines++;
                }
            }

            updatePreferredSize();

            rebuildPlacements();

            repaint();
        }

        void setStrokeProgress(double value) {

            strokeProgress = Math.max(0.0, Math.min(boardCode.length(), value));

            updatePreferredSize();

            repaint();

            autoScrollToWritingPosition();
        }

        private void autoScrollToWritingPosition() {

            if (boardScrollPane == null) {
                return;
            }

            autoScrollToY(getCurrentTipPosition().y);
        }

        private void autoScrollToY(int markerY) {

            if (boardScrollPane == null) {
                return;
            }

            int viewportHeight =
                    boardScrollPane.getViewport().getHeight();

            int visibleBottom =
                    boardScrollPane.getViewport()
                            .getViewPosition().y
                            + viewportHeight;

            // markerY is in board units; the viewport is in screen pixels
            if (markerY * zoom + lineHeight * zoom > visibleBottom - 65) {

                int targetY = Math.max(
                        0,
                        (int) (markerY * zoom) - viewportHeight + 100
                );

                SwingUtilities.invokeLater(() -> boardScrollPane.getViewport()
                        .setViewPosition(
                                new Point(0, targetY)
                        ));
            }
        }

        private void updatePreferredSize() {

            FontMetrics fm = getFontMetrics(WRITING_FONT);

            ascent = fm.getAscent();

            glyphHeight = Math.max(22, (int) Math.round(fm.getAscent() * 1.05));

            lineHeight = Math.max(fm.getHeight() + EXTRA_LINE_SPACING, glyphHeight + 14);

            int height = Math.max(TOP_MARGIN + totalLines * lineHeight, textBottomY) + 140;

            height = Math.max(height, (int) artworksBottom() + 60);

            int width = Math.max(
                    650,
                    boardScrollPane == null
                            ? 650
                            : (int) (boardScrollPane.getViewport().getWidth() / zoom)
            );

            setPreferredSize(new Dimension((int) Math.round(width * zoom), (int) Math.round(height * zoom)));

            revalidate();
        }

        private void rebuildPlacements() {

            placements.clear();

            if (boardCode.isEmpty()) {
                textBottomY = TOP_MARGIN + ascent;
                updatePreferredSize();
                return;
            }

            FontMetrics fm = getFontMetrics(WRITING_FONT);

            String[] lines = boardCode.split("\n", -1);

            int viewportWidth = boardScrollPane == null
                    ? 0
                    : boardScrollPane.getViewport().getWidth();
            int widthSource = viewportWidth > 0
                    ? (int) Math.round(viewportWidth / zoom)
                    : (getWidth() > 0 ? (int) Math.round(getWidth() / zoom) : 720);

            int availableWidth = Math.max(120, widthSource - LEFT_MARGIN - 35);

            int currentY = TOP_MARGIN + ascent;

            int codeIndex = 0;

            for (String line : lines) {

                String trimmedLine = line.trim();

                Color lineColor = getCodeColor(line, trimmedLine);

                int x = LEFT_MARGIN;

                for (int i = 0; i < line.length(); i++) {

                    char ch = line.charAt(i);

                    int adv = glyphAdvance(ch, fm);

                    if (x + adv > availableWidth && x > LEFT_MARGIN) {
                        x = LEFT_MARGIN;
                        currentY += lineHeight;
                    }

                    placements.add(new GlyphPlacement(ch, x, currentY, adv, lineColor, codeIndex++));

                    x += adv;
                }

                // The newline that ends this line
                codeIndex++;

                currentY += lineHeight;
            }

            textBottomY = currentY;

            updatePreferredSize();
        }

        private int glyphAdvance(char ch, FontMetrics fm) {

            if (ch == ' ') {
                return Math.max(10, (int) Math.round(glyphHeight * 0.45));
            }

            int base = fm.charWidth(ch);

            if (base <= 0) {
                base = (int) Math.round(glyphHeight * 0.6);
            }

            return Math.max(10, Math.round(base * 1.05f));
        }

        private Point getCurrentTipPosition() {

            if (placements.isEmpty()) {
                return new Point(LEFT_MARGIN, TOP_MARGIN + ascent);
            }

            int idx = Math.min(placements.size() - 1, (int) Math.floor(strokeProgress));

            double frac = strokeProgress - Math.floor(strokeProgress);

            GlyphPlacement p = placements.get(idx);

            double topY = p.baselineY - glyphHeight * 0.82;

            HandwritingGlyph glyph = getGlyphLibrary().getGlyph(p.ch, WRITING_FONT);

            Point2DDouble tip = glyph.sampleTipAt(frac, p.x, topY, p.width, glyphHeight);

            return new Point((int) Math.round(tip.x), (int) Math.round(tip.y));
        }

        private Color getCodeColor(
                String line,
                String trimmedLine
        ) {

            if (
                    trimmedLine.matches(
                            "^(public\\s+)?(abstract\\s+|final\\s+)?(class|interface|enum|record)\\b.*"
                    )
            ) {
                return GREEN;
            }

            if (line.matches(".*\\b(public|private|protected)\\b.*\\(.*")) {
                return BLUE;
            }

            if (
                    trimmedLine.matches(
                            ".*\\b(int|long|double|float|boolean|char|String|byte|short|var|HashSet|ArrayList|List|Map)\\b.*[;=].*"
                    ) &&
                            !trimmedLine.contains("return ")
            ) {
                return YELLOW;
            }

            if (
                    trimmedLine.matches(
                            "^(if|else|for|while|switch|case|return|throw|try|catch|finally|break|continue)\\b.*"
                    )
            ) {
                return RED;
            }

            if (trimmedLine.startsWith("import ")) {
                return GREEN;
            }

            if (
                    trimmedLine.startsWith("//") ||
                            trimmedLine.startsWith("/*") ||
                            trimmedLine.startsWith("*")
            ) {
                return BLACK;
            }

            return BLACK;
        }

        // ---------- digital board: mouse tools ----------

        private void installBoardMouseHandling() {

            MouseAdapter mouse = new MouseAdapter() {

                @Override
                public void mousePressed(MouseEvent e) {

                    if (e.getButton() == MouseEvent.BUTTON1) {
                        handleToolPress((int) (e.getX() / zoom), (int) (e.getY() / zoom));
                    }
                }

                @Override
                public void mouseDragged(MouseEvent e) {
                    handleToolDrag((int) (e.getX() / zoom), (int) (e.getY() / zoom));
                }

                @Override
                public void mouseReleased(MouseEvent e) {
                    lastInkPoint = null;
                    finishShape();
                }
            };

            addMouseListener(mouse);

            addMouseMotionListener(mouse);
        }

        private void handleToolPress(int x, int y) {

            Point2DDouble point = new Point2DDouble(x, y);

            switch (activeTool) {

                case PEN, HIGHLIGHT -> {
                    rememberState();
                    lastInkPoint = point;
                    drawInk(point, point, false);
                }

                case ERASER -> {
                    rememberState();
                    lastInkPoint = point;
                    drawInk(point, point, true);
                    eraseTextAt(x, y);
                }

                case FILL -> {
                    rememberState();
                    floodFill(x, y);
                }

                case TEXT -> addTextAt(x, y);

                case LINE, ARROW, RECT, ELLIPSE -> {
                    rememberState();
                    shapeTool = activeTool;
                    shapeStart = point;
                    shapeEnd = point;
                    lastInkPoint = point;
                }

                default -> {
                    // SCROLL: nothing to draw
                }
            }
        }

        private void handleToolDrag(int x, int y) {

            if (lastInkPoint == null) {
                return;
            }

            Point2DDouble point = new Point2DDouble(x, y);

            if (shapeTool != null) {
                shapeEnd = point;
                repaint();
            } else if (activeTool == BoardTool.PEN || activeTool == BoardTool.HIGHLIGHT) {
                drawInk(lastInkPoint, point, false);
            } else if (activeTool == BoardTool.ERASER) {
                drawInk(lastInkPoint, point, true);
                eraseTextAt(x, y);
            }

            lastInkPoint = point;
        }

        // Makes the layers at least as big as the board, keeping what was already drawn
        private void ensureLayers() {

            int w = Math.max(1, (int) (Math.max(getWidth(), getPreferredSize().width) / zoom));
            int h = Math.max(1, (int) (Math.max(getHeight(), getPreferredSize().height) / zoom));

            if (inkLayer != null) {
                w = Math.max(w, inkLayer.getWidth());
                h = Math.max(h, inkLayer.getHeight());

                if (inkLayer.getWidth() == w && inkLayer.getHeight() == h) {
                    return;
                }
            }

            inkLayer = growLayer(inkLayer, w, h);
            fillLayer = growLayer(fillLayer, w, h);
        }

        // Board zoom: the board is drawn scaled, and mouse positions are converted back to board units
        private double zoom = 1.0;

        void setZoom(double value) {
            zoom = value;
            rebuildPlacements();
            repaint();
        }

        private BufferedImage growLayer(BufferedImage old, int w, int h) {

            BufferedImage image = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);

            if (old != null) {
                Graphics2D g = image.createGraphics();
                g.drawImage(old, 0, 0, null);
                g.dispose();
            }

            return image;
        }

        // Pen ink (or eraser, when erase is true) from one point to the next
        private void drawInk(Point2DDouble from, Point2DDouble to, boolean erase) {

            ensureLayers();

            boolean highlight = activeTool == BoardTool.HIGHLIGHT;

            float width = erase ? 18f : highlight ? 22f : penWidth;

            Graphics2D g = inkLayer.createGraphics();

            try {

                g.setRenderingHint(
                        RenderingHints.KEY_ANTIALIASING,
                        RenderingHints.VALUE_ANTIALIAS_ON
                );

                if (erase) {
                    g.setComposite(AlphaComposite.Clear);
                } else if (highlight) {
                    // Semi-transparent marker over the text
                    g.setColor(new Color(penColour.getRed(), penColour.getGreen(), penColour.getBlue(), 90));
                } else {
                    g.setColor(currentInkColour());
                }

                g.setStroke(new BasicStroke(width, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));

                if (from.x == to.x && from.y == to.y) {

                    int size = Math.max(1, Math.round(width));

                    g.fillOval(
                            (int) Math.round(to.x) - size / 2,
                            (int) Math.round(to.y) - size / 2,
                            size,
                            size
                    );

                } else {
                    g.draw(new Line2D.Double(from.x, from.y, to.x, to.y));
                }

            } finally {
                g.dispose();
            }

            repaint();
        }

        // Fills the region around (sx, sy) with the pen colour. Pen ink and completed shapes are walls.
        private void floodFill(int sx, int sy) {

            ensureLayers();

            int w = inkLayer.getWidth();
            int h = inkLayer.getHeight();

            if (sx < 0 || sy < 0 || sx >= w || sy >= h) {
                return;
            }

            int[] ink = inkLayer.getRGB(0, 0, w, h, null, 0, w);

            int start = sy * w + sx;

            if ((ink[start] >>> 24) > 40) {
                return; // clicked on a line
            }

            int fillArgb = penColour.getRGB();

            boolean[] seen = new boolean[w * h];

            int[] queue = new int[w * h];

            int head = 0;
            int tail = 0;

            queue[tail++] = start;

            seen[start] = true;

            final int[] dx = {-1, 1, 0, 0};
            final int[] dy = {0, 0, -1, 1};

            while (head < tail) {

                int index = queue[head++];

                int x = index % w;
                int y = index / w;

                fillLayer.setRGB(x, y, fillArgb);

                for (int k = 0; k < 4; k++) {

                    int nx = x + dx[k];
                    int ny = y + dy[k];

                    if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
                        continue;
                    }

                    int next = ny * w + nx;

                    if (seen[next] || (ink[next] >>> 24) > 40) {
                        continue;
                    }

                    seen[next] = true;

                    queue[tail++] = next;
                }
            }

            repaint();
        }

        // Puts a completed shape's outline into the ink layer so fills stop at it
        private void rasterizeArtwork(Artwork artwork) {

            ensureLayers();

            Graphics2D g = inkLayer.createGraphics();

            try {

                g.setRenderingHint(
                        RenderingHints.KEY_ANTIALIASING,
                        RenderingHints.VALUE_ANTIALIAS_ON
                );

                g.setColor(artwork.color);

                g.setStroke(new BasicStroke(artwork.lineWidth, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));

                for (StrokeSegment segment : artwork.strokes) {

                    Path2D path = new Path2D.Double();

                    boolean first = true;

                    for (Point2DDouble p : segment.points) {
                        if (first) {
                            path.moveTo(p.x, p.y);
                            first = false;
                        } else {
                            path.lineTo(p.x, p.y);
                        }
                    }

                    g.draw(path);
                }

            } finally {
                g.dispose();
            }
        }

        private void addTextAt(int x, int y) {

            String text = JOptionPane.showInputDialog(
                    AnimatedCodeWriter.this,
                    "Text to write on the board:"
            );

            if (text == null || text.isBlank()) {
                return;
            }

            int style = (textBold ? Font.BOLD : Font.PLAIN) | (textItalic ? Font.ITALIC : 0);

            Font font = new Font(textFontName, style, textFontSize);

            FontMetrics fm = getFontMetrics(font);

            rememberState();

            textItems.add(new TextItem(
                    text, x, y, font, penColour,
                    fm.stringWidth(text), fm.getHeight(), textUnderline
            ));

            repaint();
        }

        private void eraseTextAt(int x, int y) {

            textItems.removeIf(t ->
                    x >= t.x() && x <= t.x() + t.width()
                            && y >= t.y() && y <= t.y() + t.height()
            );
        }

        @Override
        protected void paintComponent(Graphics g) {

            super.paintComponent(g);

            int nonNewlineCount = 0;
            for (int i = 0; i < boardCode.length(); i++) {
                if (boardCode.charAt(i) != '\n') {
                    nonNewlineCount++;
                }
            }

            if (placements.size() != nonNewlineCount && !boardCode.isEmpty()) {
                rebuildPlacements();
            }

            Graphics2D g2 = (Graphics2D) g.create();

            try {
                g2.scale(zoom, zoom);

                g2.setRenderingHint(
                        RenderingHints.KEY_ANTIALIASING,
                        RenderingHints.VALUE_ANTIALIAS_ON
                );
                g2.setRenderingHint(
                        RenderingHints.KEY_STROKE_CONTROL,
                        RenderingHints.VALUE_STROKE_PURE
                );
                g2.setRenderingHint(
                        RenderingHints.KEY_RENDERING,
                        RenderingHints.VALUE_RENDER_QUALITY
                );

                drawRuledGuides(g2);

                if (fillLayer != null) {
                    g2.drawImage(fillLayer, 0, 0, null);
                }

                int totalPlacements = placements.size();

                Rectangle clip = g2.getClipBounds();

                int fullChars = (int) Math.floor(strokeProgress);

                double partialFrac = strokeProgress - fullChars;

                HandwritingSample activeSample = null;

                for (int placementIdx = 0; placementIdx < totalPlacements; placementIdx++) {

                    GlyphPlacement p = placements.get(placementIdx);

                    // Skip glyphs that are not on screen (keeps long uploaded documents fast)
                    if (clip != null && (
                            p.baselineY() + 4 < clip.y ||
                                    p.baselineY() - glyphHeight > clip.y + clip.height)) {
                        continue;
                    }

                    int codeIdx = p.codeIndex();

                    if (codeIdx < fullChars) {

                        drawGlyphPartial(g2, p, 1.0, null);

                    } else if (codeIdx == fullChars && (isPlaying || isPaused)) {

                        List<HandwritingSample> outSamples = new ArrayList<>();

                        drawGlyphPartial(g2, p, partialFrac, outSamples);

                        if (!outSamples.isEmpty()) {
                            activeSample = outSamples.getLast();
                        }

                    } else if (codeIdx == fullChars && strokeProgress > 0.0) {

                        drawGlyphPartial(g2, p, partialFrac, null);
                    }
                }

                // Pen ink over the text, then typed text
                if (inkLayer != null) {
                    g2.drawImage(inkLayer, 0, 0, null);
                }

                // Live preview of the shape being dragged out
                if (shapeTool != null && shapeStart != null && shapeEnd != null) {
                    paintShape(g2, shapeTool, shapeStart, shapeEnd, currentInkColour(), penWidth);
                }

                for (TextItem item : textItems) {
                    int ascent = getFontMetrics(item.font()).getAscent();
                    g2.setFont(item.font());
                    g2.setColor(item.color());
                    g2.drawString(item.text(), item.x(), item.y() + ascent);

                    if (item.underline()) {
                        int underlineY = item.y() + ascent + 3;
                        g2.setStroke(new BasicStroke(Math.max(1f, item.font().getSize() / 16f)));
                        g2.drawLine(item.x(), underlineY, item.x() + item.width(), underlineY);
                    }
                }

                // Shapes and images
                for (Artwork artwork : artworks) {
                    artwork.draw(g2);
                }

                // The hand follows whichever is being drawn right now: artwork first, then text
                Point2DDouble handPosition = null;

                Artwork pending = nextIncompleteArtwork();

                if (pending != null && (timer.isRunning() || isPaused)) {

                    handPosition = pending.positionAt(pending.progress);

                } else if ((isPlaying || isPaused) && strokeProgress < boardCode.length()) {

                    if (activeSample != null) {
                        handPosition = new Point2DDouble(activeSample.x, activeSample.y);
                        lastAngle = activeSample.angle;
                    } else {
                        Point tip = getCurrentTipPosition();
                        handPosition = new Point2DDouble(tip.x, tip.y);
                    }
                }

                if (handPosition != null) {
                    switch (handVisualMode) {
                        case HAND_WITH_MARKER -> drawHand(g2, handPosition.x, handPosition.y);
                        case MARKER_ONLY -> drawMarker(g2, handPosition.x, handPosition.y);
                        case NOTHING -> {
                            // Keep the writing animation visible without a moving pointer.
                        }
                    }
                }

            } finally {
                g2.dispose();
            }
        }

        // ---------- shapes and images ----------

        private double artworksBottom() {

            double bottom = 0.0;

            for (Artwork artwork : artworks) {
                bottom = Math.max(bottom, artwork.bottom);
            }

            return bottom;
        }

        // Shapes and images go below the text and below whatever was drawn before them
        private int nextArtworkTop() {

            return (int) Math.max(textBottomY, artworksBottom()) + 30;
        }

        Artwork nextIncompleteArtwork() {

            for (Artwork artwork : artworks) {
                if (!artwork.isComplete()) {
                    return artwork;
                }
            }

            return null;
        }

        // Adds strokes given in local coordinates (top-left = 0,0) and moves them below the text
        void addArtwork(List<List<Point2DDouble>> localStrokes, Color color, float lineWidth) {

            addArtwork(localStrokes, color, lineWidth, null, 0, 0, null);
        }

        // With `colour` != null the sketch is followed by a colour fill of that picture, cell by cell
        // in `fillOrder` (background cells are not listed). Local (0,0) is the top-left corner of the picture.
        void addArtwork(
                List<List<Point2DDouble>> localStrokes,
                Color color,
                float lineWidth,
                BufferedImage colour,
                int cols,
                int rows,
                int[] fillOrder
        ) {

            double minX = Double.MAX_VALUE;
            double minY = Double.MAX_VALUE;

            for (List<Point2DDouble> stroke : localStrokes) {
                for (Point2DDouble p : stroke) {
                    minX = Math.min(minX, p.x);
                    minY = Math.min(minY, p.y);
                }
            }

            double dx = LEFT_MARGIN + 30 - minX;
            double dy = nextArtworkTop() - minY;

            List<List<Point2DDouble>> placed = new ArrayList<>();

            for (List<Point2DDouble> stroke : localStrokes) {

                List<Point2DDouble> moved = new ArrayList<>(stroke.size());

                for (Point2DDouble p : stroke) {
                    moved.add(new Point2DDouble(p.x + dx, p.y + dy));
                }

                placed.add(moved);
            }

            Artwork artwork = new Artwork(placed, color, lineWidth);

            if (colour != null) {
                artwork.attachFill(colour, fillOrder, cols, rows, dx, dy);
            }

            artworks.add(artwork);

            updatePreferredSize();

            repaint();
        }

        void advanceArtwork(Artwork artwork, double distance) {

            artwork.progress = Math.min(artwork.totalLength, artwork.progress + distance);

            if (artwork.isComplete() && !artwork.rasterized) {
                rasterizeArtwork(artwork);
                artwork.rasterized = true;
            }

            Point2DDouble tip = artwork.positionAt(artwork.progress);

            repaint();

            autoScrollToY((int) Math.round(tip.y));
        }

        void clearArtworks() {

            artworks.clear();

            inkLayer = null;
            fillLayer = null;
            textItems.clear();

            updatePreferredSize();

            repaint();
        }

        private void drawRuledGuides(Graphics2D g2) {

            g2.setColor(new Color(242, 246, 250));
            g2.setStroke(new BasicStroke(1.0f));

            int y = TOP_MARGIN + ascent;
            int maxY = getHeight() - 20;

            while (y < maxY) {
                g2.drawLine(LEFT_MARGIN - 10, y + 3, getWidth() - 25, y + 3);
                y += lineHeight;
            }
        }

        private void drawGlyphPartial(
                Graphics2D g2,
                GlyphPlacement p,
                double fraction,
                List<HandwritingSample> outSamples
        ) {

            if (Character.isWhitespace(p.ch) || fraction <= 0.0) {
                return;
            }

            double topY = p.baselineY - glyphHeight * 0.82;

            HandwritingGlyph glyph = getGlyphLibrary().getGlyph(p.ch, WRITING_FONT);

            glyph.drawPartial(g2, p.x, topY, p.width, glyphHeight, fraction, p.color, outSamples);
        }

        // Draws Hand.png so that its pen tip sits exactly on the point being written
        private void drawHand(Graphics2D g2, double tipX, double tipY) {

            if (HAND_IMAGE == null) {

                g2.setColor(new Color(20, 20, 20));
                g2.fillOval((int) Math.round(tipX) - 3, (int) Math.round(tipY) - 3, 6, 6);

                return;
            }

            AffineTransform old = g2.getTransform();

            g2.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION,
                    RenderingHints.VALUE_INTERPOLATION_BILINEAR
            );

            g2.translate(
                    tipX - HAND_TIP_X * HAND_SCALE,
                    tipY - HAND_TIP_Y * HAND_SCALE
            );

            g2.scale(HAND_SCALE, HAND_SCALE);

            g2.drawImage(HAND_IMAGE, 0, 0, null);

            g2.setTransform(old);
        }

        private void drawMarker(Graphics2D g2, double tipX, double tipY) {

            AffineTransform old = g2.getTransform();
            g2.translate(tipX, tipY);
            g2.rotate(-Math.PI / 4);

            g2.setColor(new Color(45, 50, 58));
            g2.fillRoundRect(-4, -24, 8, 19, 4, 4);

            g2.setColor(new Color(230, 75, 65));
            g2.fillRect(-3, -20, 6, 3);

            Polygon nib = new Polygon(
                    new int[]{-4, 4, 0},
                    new int[]{-5, -5, 0},
                    3
            );
            g2.setColor(new Color(45, 50, 58));
            g2.fillPolygon(nib);

            g2.setTransform(old);
        }
    }

    // ==========================================
    // HANDWRITING STROKE ENGINE
    // ==========================================

    // ==========================================
    // SHAPES AND IMAGES -> PEN STROKES
    // ==========================================

    private static BufferedImage loadAssetImage(String fileName) {

        List<File> candidates = new ArrayList<>();

        candidates.add(new File(HAND_IMAGE_PATH));

        candidates.add(new File(fileName));

        candidates.add(new File(System.getProperty("user.dir"), fileName));

        try {
            File location = new File(
                    AnimatedCodeWriter.class.getProtectionDomain().getCodeSource().getLocation().toURI()
            );

            candidates.add(new File(location.isDirectory() ? location : location.getParentFile(), fileName));

        } catch (Exception ignored) {
            // fall through to the other candidates
        }

        for (File candidate : candidates) {

            if (candidate.isFile()) {

                try {

                    BufferedImage image = ImageIO.read(candidate);

                    if (image != null) {
                        return image;
                    }

                } catch (IOException ignored) {
                    // try the next location
                }
            }
        }

        System.err.println("Hand image not found: " + fileName + ". A plain pen tip will be drawn instead.");

        return null;
    }

    private static List<Point2DDouble> rectangleOutline(double x, double y, double w, double h) {

        return List.of(
                new Point2DDouble(x, y),
                new Point2DDouble(x + w, y),
                new Point2DDouble(x + w, y + h),
                new Point2DDouble(x, y + h),
                new Point2DDouble(x, y)
        );
    }

    // Shape outlines in local coordinates (top-left at 0,0)
    private static List<List<Point2DDouble>> buildShapeStrokes(String shape) {

        List<List<Point2DDouble>> strokes = new ArrayList<>();

        switch (shape) {

            case "Circle" -> {
                double r = 80;
                List<Point2DDouble> circle = new ArrayList<>();
                for (int i = 0; i <= 120; i++) {
                    double angle = 2 * Math.PI * i / 120.0;
                    circle.add(new Point2DDouble(r + r * Math.cos(angle), r + r * Math.sin(angle)));
                }
                strokes.add(circle);
            }

            case "Rectangle" -> strokes.add(rectangleOutline(0, 0, 240, 150));

            case "Square" -> strokes.add(rectangleOutline(0, 0, 160, 160));

            case "Triangle" -> strokes.add(List.of(
                    new Point2DDouble(120, 0),
                    new Point2DDouble(240, 200),
                    new Point2DDouble(0, 200),
                    new Point2DDouble(120, 0)
            ));

            case "Box" -> {
                // Front face, back face shifted up-right, and the four connecting edges
                strokes.add(rectangleOutline(0, 50, 180, 120));
                strokes.add(rectangleOutline(60, 0, 180, 120));
                strokes.add(List.of(new Point2DDouble(0, 50), new Point2DDouble(60, 0)));
                strokes.add(List.of(new Point2DDouble(180, 50), new Point2DDouble(240, 0)));
                strokes.add(List.of(new Point2DDouble(0, 170), new Point2DDouble(60, 120)));
                strokes.add(List.of(new Point2DDouble(180, 170), new Point2DDouble(240, 120)));
            }

            default -> throw new IllegalArgumentException("Unknown shape: " + shape);
        }

        return strokes;
    }

    // Image -> grid of grey values. The grid is IMAGE_CELL pixels per cell on the board.
    private static int[] imageGridSize(BufferedImage image) {

        int cols = IMAGE_MAX_COLS;

        int rows = (int) Math.round(cols * (double) image.getHeight() / image.getWidth());

        if (rows > IMAGE_MAX_ROWS) {

            rows = IMAGE_MAX_ROWS;

            cols = (int) Math.round(rows * (double) image.getWidth() / image.getHeight());
        }

        return new int[]{Math.max(1, cols), Math.max(1, rows)};
    }

    private static float[][] toGrayGrid(BufferedImage source, int cols, int rows) {

        BufferedImage small = new BufferedImage(cols, rows, BufferedImage.TYPE_INT_RGB);

        Graphics2D g = small.createGraphics();

        g.setColor(Color.WHITE);

        g.fillRect(0, 0, cols, rows);

        // Area averaging keeps detail when a large photo is shrunk
        g.drawImage(
                source.getScaledInstance(cols, rows, Image.SCALE_AREA_AVERAGING),
                0, 0, null
        );

        g.dispose();

        float[][] gray = new float[rows][cols];

        for (int y = 0; y < rows; y++) {
            for (int x = 0; x < cols; x++) {

                int rgb = small.getRGB(x, y);

                int r = (rgb >> 16) & 0xFF;
                int green = (rgb >> 8) & 0xFF;
                int b = rgb & 0xFF;

                gray[y][x] = 0.299f * r + 0.587f * green + 0.114f * b;
            }
        }

        return gray;
    }

    // The real picture, smoothly scaled to IMAGE_CELL pixels per cell, so the colour fill looks like a photo
    // rather than blocks. Background pixels are made transparent so they are never drawn.
    private static BufferedImage colourGrid(BufferedImage source, int cols, int rows) {

        int w = cols * IMAGE_CELL;
        int h = rows * IMAGE_CELL;

        BufferedImage big = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);

        Graphics2D g = big.createGraphics();

        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.drawImage(source, 0, 0, w, h, null);

        g.dispose();

        markBackground(big);

        return big;
    }

    // Background = transparent or near-white pixels connected to the picture's border.
    // White areas inside the picture (not reachable from the border) stay as part of the subject.
    private static void markBackground(BufferedImage small) {

        int cols = small.getWidth();
        int rows = small.getHeight();

        boolean[] background = new boolean[cols * rows];

        ArrayDeque<Integer> queue = new ArrayDeque<>();

        for (int y = 0; y < rows; y++) {
            for (int x = 0; x < cols; x++) {
                boolean onBorder = x == 0 || y == 0 || x == cols - 1 || y == rows - 1;
                if (onBorder && isBackdrop(small.getRGB(x, y))) {
                    background[y * cols + x] = true;
                    queue.add(y * cols + x);
                }
            }
        }

        int[] dxs = {1, -1, 0, 0};
        int[] dys = {0, 0, 1, -1};

        while (!queue.isEmpty()) {

            int idx = queue.poll();
            int x = idx % cols;
            int y = idx / cols;

            for (int k = 0; k < 4; k++) {

                int nx = x + dxs[k];
                int ny = y + dys[k];

                if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) {
                    continue;
                }

                int n = ny * cols + nx;

                if (!background[n] && isBackdrop(small.getRGB(nx, ny))) {
                    background[n] = true;
                    queue.add(n);
                }
            }
        }

        for (int y = 0; y < rows; y++) {
            for (int x = 0; x < cols; x++) {
                if (background[y * cols + x]) {
                    small.setRGB(x, y, 0);
                }
            }
        }
    }

    private static boolean isBackdrop(int argb) {

        int alpha = (argb >>> 24) & 0xFF;
        int r = (argb >> 16) & 0xFF;
        int g = (argb >> 8) & 0xFF;
        int b = argb & 0xFF;

        return alpha < 128 || Math.min(r, Math.min(g, b)) >= 235;
    }

    // Groups the picture's subject cells into same-colour regions (4-connected) and returns the cell
    // indices (row * cols + col) in fill order: regions top-to-bottom, cells row by row inside each region.
    // Takes the cell colour from the centre pixel of each cell of the high-resolution picture
    private static int[] regionFillOrder(BufferedImage big) {

        int cols = big.getWidth() / IMAGE_CELL;
        int rows = big.getHeight() / IMAGE_CELL;

        BufferedImage cells = new BufferedImage(cols, rows, BufferedImage.TYPE_INT_ARGB);

        for (int y = 0; y < rows; y++) {
            for (int x = 0; x < cols; x++) {
                cells.setRGB(x, y, big.getRGB(x * IMAGE_CELL + 1, y * IMAGE_CELL + 1));
            }
        }

        return regionFillOrderOfCells(cells);
    }

    private static int[] regionFillOrderOfCells(BufferedImage small) {

        int cols = small.getWidth();
        int rows = small.getHeight();

        boolean[] done = new boolean[cols * rows];

        List<Integer> order = new ArrayList<>();

        int[] dxs = {1, -1, 0, 0};
        int[] dys = {0, 0, 1, -1};

        for (int start = 0; start < cols * rows; start++) {

            int sx = start % cols;
            int sy = start / cols;

            int startRGB = small.getRGB(sx, sy);

            if (done[start] || ((startRGB >>> 24) & 0xFF) == 0) {
                continue;
            }

            int key = colourKey(startRGB);

            List<Integer> region = new ArrayList<>();

            ArrayDeque<Integer> queue = new ArrayDeque<>();

            queue.add(start);
            done[start] = true;

            while (!queue.isEmpty()) {

                int idx = queue.poll();

                region.add(idx);

                int x = idx % cols;
                int y = idx / cols;

                for (int k = 0; k < 4; k++) {

                    int nx = x + dxs[k];
                    int ny = y + dys[k];

                    if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) {
                        continue;
                    }

                    int n = ny * cols + nx;

                    int rgb = small.getRGB(nx, ny);

                    if (!done[n] && ((rgb >>> 24) & 0xFF) != 0 && colourKey(rgb) == key) {
                        done[n] = true;
                        queue.add(n);
                    }
                }
            }

            Collections.sort(region);

            order.addAll(region);
        }

        int[] result = new int[order.size()];

        for (int i = 0; i < result.length; i++) {
            result[i] = order.get(i);
        }

        return result;
    }

    // Colour rounded to 4 bits per channel, so slightly different shades count as one region
    private static int colourKey(int argb) {
        return (((argb >> 16) & 0xFF) >> 4) << 8
                | (((argb >> 8) & 0xFF) >> 4) << 4
                | ((argb & 0xFF) >> 4);
    }

    private static Point2DDouble cellCenter(int x, int y) {
        return new Point2DDouble(x * IMAGE_CELL + IMAGE_CELL / 2.0, y * IMAGE_CELL + IMAGE_CELL / 2.0);
    }

    // Otsu's method: picks the grey level that best separates dark ink from light paper
    private static int otsuThreshold(float[][] gray) {

        int[] histogram = new int[256];

        int total = 0;

        for (float[] row : gray) {
            for (float value : row) {
                if (value < 0) {
                    continue; // not part of the picture (background)
                }
                histogram[Math.min(255, Math.max(0, Math.round(value)))]++;
                total++;
            }
        }

        double sumAll = 0;

        for (int i = 0; i < 256; i++) {
            sumAll += (double) i * histogram[i];
        }

        double sumBelow = 0;

        int weightBelow = 0;

        double bestVariance = -1;

        int best = 128;

        for (int t = 0; t < 256; t++) {

            weightBelow += histogram[t];

            if (weightBelow == 0) {
                continue;
            }

            int weightAbove = total - weightBelow;

            if (weightAbove == 0) {
                break;
            }

            sumBelow += (double) t * histogram[t];

            double meanBelow = sumBelow / weightBelow;

            double meanAbove = (sumAll - sumBelow) / weightAbove;

            double variance = (double) weightBelow * weightAbove
                    * (meanBelow - meanAbove) * (meanBelow - meanAbove);

            if (variance > bestVariance) {
                bestVariance = variance;
                best = t;
            }
        }

        return best;
    }

    // BLACK AND WHITE: dark areas are filled with horizontal pen lines, one row at a time
    private static List<List<Point2DDouble>> hatchDarkAreas(BufferedImage image) {

        int[] size = imageGridSize(image);

        int cols = size[0];
        int rows = size[1];

        float[][] gray = toGrayGrid(image, cols, rows);

        int threshold = otsuThreshold(gray);

        List<List<Point2DDouble>> strokes = new ArrayList<>();

        for (int y = 0; y < rows; y++) {

            int x = 0;

            while (x < cols) {

                if (gray[y][x] > threshold) {
                    x++;
                    continue;
                }

                int start = x;

                while (x < cols && gray[y][x] <= threshold) {
                    x++;
                }

                double py = y * IMAGE_CELL + IMAGE_CELL / 2.0;

                strokes.add(List.of(
                        new Point2DDouble(start * IMAGE_CELL, py),
                        new Point2DDouble(x * IMAGE_CELL, py)
                ));
            }
        }

        return strokes;
    }

    // ANIMATED: edges of the picture are traced as sketch lines
    private static List<List<Point2DDouble>> traceImageEdges(BufferedImage image) {

        int[] size = imageGridSize(image);

        int cols = size[0];
        int rows = size[1];

        float[][] g = toGrayGrid(image, cols, rows);

        boolean[][] edge = new boolean[rows][cols];

        // Sobel operator
        for (int y = 1; y < rows - 1; y++) {
            for (int x = 1; x < cols - 1; x++) {

                float gx = (g[y - 1][x + 1] + 2 * g[y][x + 1] + g[y + 1][x + 1])
                        - (g[y - 1][x - 1] + 2 * g[y][x - 1] + g[y + 1][x - 1]);

                float gy = (g[y + 1][x - 1] + 2 * g[y + 1][x] + g[y + 1][x + 1])
                        - (g[y - 1][x - 1] + 2 * g[y - 1][x] + g[y - 1][x + 1]);

                edge[y][x] = Math.hypot(gx, gy) > EDGE_THRESHOLD;
            }
        }

        boolean[][] visited = new boolean[rows][cols];

        // Neighbour offsets in circular order, so "same direction first" keeps lines smooth
        int[] dx = {1, 1, 0, -1, -1, -1, 0, 1};
        int[] dy = {0, 1, 1, 1, 0, -1, -1, -1};

        List<List<Point2DDouble>> strokes = new ArrayList<>();

        for (int y = 0; y < rows; y++) {
            for (int x = 0; x < cols; x++) {

                if (!edge[y][x] || visited[y][x]) {
                    continue;
                }

                List<Point2DDouble> path = new ArrayList<>();

                int cx = x;
                int cy = y;
                int dir = 0;

                visited[cy][cx] = true;
                path.add(cellCenter(cx, cy));

                while (true) {

                    int found = -1;

                    for (int k = 0; k < 8; k++) {

                        int d = (dir + k) % 8;

                        int nx = cx + dx[d];
                        int ny = cy + dy[d];

                        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows
                                && edge[ny][nx] && !visited[ny][nx]) {
                            found = d;
                            break;
                        }
                    }

                    if (found < 0) {
                        break;
                    }

                    cx += dx[found];
                    cy += dy[found];
                    dir = found;

                    visited[cy][cx] = true;
                    path.add(cellCenter(cx, cy));
                }

                if (path.size() >= 3) {
                    strokes.add(path);
                }
            }
        }

        return strokes;
    }

    private record Point2DDouble(double x, double y) {
    }

    private record HandwritingSample(double x, double y, double angle, boolean penDown, Color color) {
    }

    // One shape or image on the board: a list of pen strokes in board coordinates,
    // drawn left to right, stroke after stroke, as the animation progresses.
    private static class Artwork {

        final List<StrokeSegment> strokes = new ArrayList<>();
        final Color color;
        final float lineWidth;

        double totalLength;
        double sketchLength;
        double bottom;

        double progress = 0.0;

        // True once the outline has been copied into the ink layer (so fills stop at it)
        boolean rasterized;

        // Optional colour fill, drawn cell by cell (region by region) after the sketch
        BufferedImage fillImage;
        int[] fillOrder = new int[0];
        BufferedImage fillCanvas;
        int paintedCells;
        int fillCols;
        int fillRows;
        double fillX;
        double fillY;

        Artwork(List<List<Point2DDouble>> rawStrokes, Color color, float lineWidth) {

            this.color = color;
            this.lineWidth = lineWidth;

            double sum = 0.0;
            double maxY = 0.0;

            for (List<Point2DDouble> raw : rawStrokes) {

                if (raw.size() < 2) {
                    continue;
                }

                StrokeSegment segment = new StrokeSegment(raw);

                strokes.add(segment);

                sum += segment.length;

                for (Point2DDouble p : raw) {
                    maxY = Math.max(maxY, p.y);
                }
            }

            this.sketchLength = Math.max(0.001, sum);
            this.totalLength = sketchLength;
            this.bottom = maxY;
        }

        // Adds the colour fill after the sketch. (x, y) is the board position of the picture's top-left corner.
        void attachFill(BufferedImage image, int[] order, int cols, int rows, double x, double y) {

            fillImage = image;
            fillOrder = order == null ? new int[0] : order;
            fillCanvas = new BufferedImage(cols * IMAGE_CELL, rows * IMAGE_CELL, BufferedImage.TYPE_INT_ARGB);
            fillCols = cols;
            fillRows = rows;
            fillX = x;
            fillY = y;

            totalLength = sketchLength + fillOrder.length * FILL_COST_PER_CELL;

            bottom = Math.max(bottom, y + rows * IMAGE_CELL);
        }

        boolean isComplete() {
            return progress >= totalLength;
        }

        // Board position of the pen after travelling `distance` along the artwork
        Point2DDouble positionAt(double distance) {

            if (fillImage != null && fillOrder.length > 0 && distance > sketchLength) {

                int i = (int) Math.min(
                        fillOrder.length - 1,
                        Math.floor((distance - sketchLength) / FILL_COST_PER_CELL)
                );

                int cell = fillOrder[i];

                int row = cell / fillCols;
                int col = cell % fillCols;

                return new Point2DDouble(
                        fillX + col * IMAGE_CELL + IMAGE_CELL / 2.0,
                        fillY + row * IMAGE_CELL + IMAGE_CELL / 2.0
                );
            }

            if (strokes.isEmpty()) {
                return new Point2DDouble(0, 0);
            }

            double remaining = distance;

            for (StrokeSegment segment : strokes) {

                if (remaining <= segment.length) {
                    return segment.sample(remaining / segment.length);
                }

                remaining -= segment.length;
            }

            return strokes.getLast().sample(1.0);
        }

        void draw(Graphics2D g2) {

            if (progress <= 0.0) {
                return;
            }

            g2.setColor(color);

            g2.setStroke(new BasicStroke(lineWidth, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));

            double remaining = Math.min(progress, sketchLength);

            for (StrokeSegment segment : strokes) {

                if (remaining <= 0.0) {
                    break;
                }

                double fraction = Math.min(1.0, remaining / segment.length);

                Path2D path = new Path2D.Double();

                if (fraction >= 1.0) {

                    // Finished stroke: use its stored points directly
                    boolean first = true;

                    for (Point2DDouble p : segment.points) {
                        if (first) {
                            path.moveTo(p.x, p.y);
                            first = false;
                        } else {
                            path.lineTo(p.x, p.y);
                        }
                    }

                } else {

                    int steps = Math.max(2, (int) Math.ceil(segment.length * fraction / 2.0));

                    for (int i = 0; i <= steps; i++) {

                        Point2DDouble p = segment.sample(fraction * i / steps);

                        if (i == 0) {
                            path.moveTo(p.x, p.y);
                        } else {
                            path.lineTo(p.x, p.y);
                        }
                    }
                }

                g2.draw(path);

                remaining -= segment.length;
            }

            // Colour fill: paint newly finished cells into the canvas (background cells stay transparent)
            if (fillImage != null && fillOrder.length > 0 && progress > sketchLength) {

                int cells = (int) Math.min(
                        fillOrder.length,
                        Math.floor((progress - sketchLength) / FILL_COST_PER_CELL)
                );

                // Reveal each cell by copying its real picture pixels (1:1, no blocky scaling)
                while (paintedCells < cells) {

                    int cell = fillOrder[paintedCells];

                    int cellX = (cell % fillCols) * IMAGE_CELL;
                    int cellY = (cell / fillCols) * IMAGE_CELL;

                    for (int py = cellY; py < cellY + IMAGE_CELL; py++) {
                        for (int px = cellX; px < cellX + IMAGE_CELL; px++) {
                            fillCanvas.setRGB(px, py, fillImage.getRGB(px, py));
                        }
                    }

                    paintedCells++;
                }

                g2.drawImage(
                        fillCanvas,
                        (int) Math.round(fillX), (int) Math.round(fillY),
                        null
                );
            }
        }
    }

    private static class StrokeSegment {
        final List<Point2DDouble> points;
        final double length;

        StrokeSegment(List<Point2DDouble> points) {
            this.points = points;
            double sum = 0.0;
            for (int i = 1; i < points.size(); i++) {
                double dx = points.get(i).x - points.get(i - 1).x;
                double dy = points.get(i).y - points.get(i - 1).y;
                sum += Math.hypot(dx, dy);
            }
            this.length = Math.max(0.001, sum);
        }

        Point2DDouble sample(double t) {
            double target = Math.max(0.0, Math.min(1.0, t)) * length;
            double acc = 0.0;
            for (int i = 1; i < points.size(); i++) {
                Point2DDouble a = points.get(i - 1);
                Point2DDouble b = points.get(i);
                double segLen = Math.hypot(b.x - a.x, b.y - a.y);
                if (acc + segLen >= target || i == points.size() - 1) {
                    double localT = segLen < 1e-6 ? 0.0 : (target - acc) / segLen;
                    return new Point2DDouble(
                            a.x + (b.x - a.x) * localT,
                            a.y + (b.y - a.y) * localT
                    );
                }
                acc += segLen;
            }
            return points.getLast();
        }

        double angleAt(double t) {
            double eps = 0.03;
            Point2DDouble p1 = sample(Math.max(0.0, t - eps));
            Point2DDouble p2 = sample(Math.min(1.0, t + eps));
            return Math.atan2(p2.y - p1.y, p2.x - p1.x);
        }
    }

    private static class HandwritingGlyph {
        final List<StrokeSegment> strokes;
        final double totalLength;

        HandwritingGlyph(List<List<Point2DDouble>> rawStrokes) {
            this.strokes = new ArrayList<>();
            double sum = 0.0;
            for (List<Point2DDouble> raw : rawStrokes) {
                if (raw.size() >= 2) {
                    StrokeSegment seg = new StrokeSegment(raw);
                    strokes.add(seg);
                    sum += seg.length;
                }
            }
            this.totalLength = Math.max(0.001, sum);
        }

        void drawPartial(
                Graphics2D g2,
                double x,
                double y,
                double w,
                double h,
                double fraction,
                Color color,
                List<HandwritingSample> outSamples
        ) {
            if (strokes.isEmpty()) {
                return;
            }

            double clamped = Math.max(0.0, Math.min(1.0, fraction));
            double targetLen = clamped * totalLength;
            double acc = 0.0;

            float strokeWidth = (float) Math.max(2.1, h * 0.115);
            Stroke stroke = new BasicStroke(
                    strokeWidth,
                    BasicStroke.CAP_ROUND,
                    BasicStroke.JOIN_ROUND
            );
            g2.setStroke(stroke);
            g2.setColor(color);

            for (StrokeSegment seg : strokes) {
                if (acc >= targetLen) {
                    break;
                }

                double segRemaining = targetLen - acc;
                double segFrac = Math.min(1.0, segRemaining / seg.length);

                Path2D path = new Path2D.Double();
                int steps = Math.max(8, (int) Math.ceil(seg.length * 45.0 * segFrac));
                for (int i = 0; i <= steps; i++) {
                    double t = (i / (double) steps) * segFrac;
                    Point2DDouble pt = seg.sample(t);
                    double sx = x + pt.x * w;
                    double sy = y + pt.y * h;
                    if (i == 0) {
                        path.moveTo(sx, sy);
                    } else {
                        path.lineTo(sx, sy);
                    }
                }
                g2.draw(path);

                if (outSamples != null) {
                    Point2DDouble tip = seg.sample(segFrac);
                    double angle = seg.angleAt(segFrac);
                    outSamples.add(new HandwritingSample(
                            x + tip.x * w,
                            y + tip.y * h,
                            angle,
                            true,
                            color
                    ));
                }

                acc += seg.length;
            }
        }

        Point2DDouble sampleTipAt(
                double fraction,
                double x,
                double y,
                double w,
                double h
        ) {
            if (strokes.isEmpty()) {
                return new Point2DDouble(x + w * 0.5, y + h * 0.8);
            }

            double clamped = Math.max(0.0, Math.min(1.0, fraction));
            double targetLen = clamped * totalLength;
            double acc = 0.0;

            for (StrokeSegment seg : strokes) {
                if (acc + seg.length >= targetLen) {
                    double segFrac = (targetLen - acc) / seg.length;
                    Point2DDouble pt = seg.sample(segFrac);
                    return new Point2DDouble(x + pt.x * w, y + pt.y * h);
                }
                acc += seg.length;
            }

            StrokeSegment last = strokes.getLast();
            Point2DDouble pt = last.sample(1.0);
            return new Point2DDouble(x + pt.x * w, y + pt.y * h);
        }
    }

    private static class HandwritingGlyphLibrary {

        private final Map<Character, HandwritingGlyph> customGlyphs = new HashMap<>();

        HandwritingGlyphLibrary() {
            registerUppercase();
            registerLowercase();
            registerDigitsAndPunctuation();
        }

        HandwritingGlyph getGlyph(char ch, Font fallbackFont) {
            HandwritingGlyph custom = customGlyphs.get(ch);
            if (custom != null) {
                return custom;
            }
            return buildFromFontOutline(ch, fallbackFont);
        }

        private List<Point2DDouble> line(double x1, double y1, double x2, double y2, int steps) {
            List<Point2DDouble> pts = new ArrayList<>();
            for (int i = 0; i <= steps; i++) {
                double t = i / (double) steps;
                pts.add(new Point2DDouble(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t));
            }
            return pts;
        }

        private List<Point2DDouble> quad(
                double x0, double y0,
                double cx, double cy,
                double x1, double y1,
                int steps
        ) {
            List<Point2DDouble> pts = new ArrayList<>();
            for (int i = 0; i <= steps; i++) {
                double t = i / (double) steps;
                double u = 1.0 - t;
                double x = u * u * x0 + 2 * u * t * cx + t * t * x1;
                double y = u * u * y0 + 2 * u * t * cy + t * t * y1;
                pts.add(new Point2DDouble(x, y));
            }
            return pts;
        }

        private void registerUppercase() {
            customGlyphs.put('R', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.18, 0.92, 12),
                    quad(0.18, 0.08, 0.88, 0.06, 0.82, 0.44, 14),
                    quad(0.82, 0.44, 0.65, 0.52, 0.18, 0.52, 10),
                    line(0.46, 0.52, 0.88, 0.92, 12)
            )));
            customGlyphs.put('A', new HandwritingGlyph(List.of(
                    line(0.50, 0.08, 0.12, 0.92, 12),
                    line(0.50, 0.08, 0.88, 0.92, 12),
                    line(0.25, 0.62, 0.75, 0.62, 8)
            )));
            customGlyphs.put('B', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.18, 0.92, 12),
                    quad(0.18, 0.08, 0.85, 0.08, 0.78, 0.46, 12),
                    quad(0.78, 0.46, 0.55, 0.49, 0.18, 0.49, 8),
                    quad(0.18, 0.49, 0.90, 0.52, 0.80, 0.92, 12),
                    line(0.80, 0.92, 0.18, 0.92, 8)
            )));
            customGlyphs.put('C', new HandwritingGlyph(List.of(
                    quad(0.84, 0.18, 0.22, 0.04, 0.18, 0.52, 16),
                    quad(0.18, 0.52, 0.24, 0.98, 0.84, 0.84, 16)
            )));
            customGlyphs.put('D', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.18, 0.92, 12),
                    quad(0.18, 0.08, 0.92, 0.12, 0.90, 0.50, 14),
                    quad(0.90, 0.50, 0.88, 0.90, 0.18, 0.92, 14)
            )));
            customGlyphs.put('E', new HandwritingGlyph(List.of(
                    line(0.20, 0.08, 0.20, 0.92, 12),
                    line(0.20, 0.08, 0.82, 0.08, 8),
                    line(0.20, 0.50, 0.70, 0.50, 7),
                    line(0.20, 0.92, 0.84, 0.92, 8)
            )));
            customGlyphs.put('F', new HandwritingGlyph(List.of(
                    line(0.20, 0.08, 0.20, 0.92, 12),
                    line(0.20, 0.08, 0.84, 0.08, 8),
                    line(0.20, 0.50, 0.72, 0.50, 7)
            )));
            customGlyphs.put('G', new HandwritingGlyph(List.of(
                    quad(0.82, 0.18, 0.20, 0.04, 0.18, 0.52, 16),
                    quad(0.18, 0.52, 0.22, 0.96, 0.82, 0.88, 14),
                    line(0.82, 0.88, 0.82, 0.54, 7),
                    line(0.52, 0.54, 0.86, 0.54, 6)
            )));
            customGlyphs.put('H', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.18, 0.92, 12),
                    line(0.82, 0.08, 0.82, 0.92, 12),
                    line(0.18, 0.50, 0.82, 0.50, 8)
            )));
            customGlyphs.put('I', new HandwritingGlyph(List.of(
                    line(0.50, 0.08, 0.50, 0.92, 12),
                    line(0.30, 0.08, 0.70, 0.08, 5),
                    line(0.30, 0.92, 0.70, 0.92, 5)
            )));
            customGlyphs.put('J', new HandwritingGlyph(List.of(
                    line(0.68, 0.08, 0.68, 0.74, 10),
                    quad(0.68, 0.74, 0.60, 0.96, 0.22, 0.82, 10)
            )));
            customGlyphs.put('K', new HandwritingGlyph(List.of(
                    line(0.20, 0.08, 0.20, 0.92, 12),
                    line(0.82, 0.08, 0.22, 0.52, 10),
                    line(0.34, 0.46, 0.86, 0.92, 10)
            )));
            customGlyphs.put('L', new HandwritingGlyph(List.of(
                    line(0.20, 0.08, 0.20, 0.92, 12),
                    line(0.20, 0.92, 0.84, 0.92, 8)
            )));
            customGlyphs.put('M', new HandwritingGlyph(List.of(
                    line(0.14, 0.92, 0.14, 0.08, 12),
                    line(0.14, 0.08, 0.50, 0.62, 10),
                    line(0.50, 0.62, 0.86, 0.08, 10),
                    line(0.86, 0.08, 0.86, 0.92, 12)
            )));
            customGlyphs.put('N', new HandwritingGlyph(List.of(
                    line(0.18, 0.92, 0.18, 0.08, 12),
                    line(0.18, 0.08, 0.82, 0.92, 14),
                    line(0.82, 0.92, 0.82, 0.08, 12)
            )));
            customGlyphs.put('O', new HandwritingGlyph(List.of(
                    quad(0.50, 0.08, 0.92, 0.12, 0.88, 0.50, 14),
                    quad(0.88, 0.50, 0.86, 0.92, 0.50, 0.92, 14),
                    quad(0.50, 0.92, 0.12, 0.90, 0.14, 0.50, 14),
                    quad(0.14, 0.50, 0.16, 0.10, 0.50, 0.08, 14)
            )));
            customGlyphs.put('P', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.18, 0.92, 12),
                    quad(0.18, 0.08, 0.88, 0.08, 0.84, 0.48, 14),
                    quad(0.84, 0.48, 0.65, 0.55, 0.18, 0.55, 10)
            )));
            customGlyphs.put('Q', new HandwritingGlyph(List.of(
                    quad(0.50, 0.08, 0.92, 0.12, 0.88, 0.50, 14),
                    quad(0.88, 0.50, 0.86, 0.90, 0.50, 0.90, 14),
                    quad(0.50, 0.90, 0.12, 0.88, 0.14, 0.50, 14),
                    quad(0.14, 0.50, 0.16, 0.10, 0.50, 0.08, 14),
                    line(0.56, 0.64, 0.92, 0.96, 8)
            )));
            customGlyphs.put('S', new HandwritingGlyph(List.of(
                    quad(0.82, 0.18, 0.35, 0.02, 0.22, 0.32, 12),
                    quad(0.22, 0.32, 0.88, 0.52, 0.80, 0.80, 12),
                    quad(0.80, 0.80, 0.45, 0.98, 0.16, 0.84, 12)
            )));
            customGlyphs.put('T', new HandwritingGlyph(List.of(
                    line(0.14, 0.08, 0.86, 0.08, 9),
                    line(0.50, 0.08, 0.50, 0.92, 12)
            )));
            customGlyphs.put('U', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.18, 0.72, 10),
                    quad(0.18, 0.72, 0.50, 0.98, 0.82, 0.72, 14),
                    line(0.82, 0.72, 0.82, 0.08, 10)
            )));
            customGlyphs.put('V', new HandwritingGlyph(List.of(
                    line(0.16, 0.08, 0.50, 0.92, 12),
                    line(0.50, 0.92, 0.84, 0.08, 12)
            )));
            customGlyphs.put('W', new HandwritingGlyph(List.of(
                    line(0.12, 0.08, 0.30, 0.92, 10),
                    line(0.30, 0.92, 0.50, 0.44, 8),
                    line(0.50, 0.44, 0.70, 0.92, 8),
                    line(0.70, 0.92, 0.88, 0.08, 10)
            )));
            customGlyphs.put('X', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.82, 0.92, 12),
                    line(0.82, 0.08, 0.18, 0.92, 12)
            )));
            customGlyphs.put('Y', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.50, 0.52, 8),
                    line(0.82, 0.08, 0.50, 0.52, 8),
                    line(0.50, 0.52, 0.50, 0.92, 8)
            )));
            customGlyphs.put('Z', new HandwritingGlyph(List.of(
                    line(0.18, 0.08, 0.82, 0.08, 8),
                    line(0.82, 0.08, 0.18, 0.92, 14),
                    line(0.18, 0.92, 0.84, 0.92, 8)
            )));
        }

        private void registerLowercase() {
            customGlyphs.put('a', new HandwritingGlyph(List.of(
                    quad(0.78, 0.42, 0.22, 0.36, 0.22, 0.68, 12),
                    quad(0.22, 0.68, 0.24, 0.94, 0.78, 0.82, 12),
                    line(0.78, 0.38, 0.78, 0.92, 10)
            )));
            customGlyphs.put('b', new HandwritingGlyph(List.of(
                    line(0.22, 0.08, 0.22, 0.92, 12),
                    quad(0.22, 0.54, 0.88, 0.42, 0.84, 0.74, 12),
                    quad(0.84, 0.74, 0.78, 0.96, 0.22, 0.90, 12)
            )));
            customGlyphs.put('c', new HandwritingGlyph(List.of(
                    quad(0.80, 0.44, 0.24, 0.34, 0.22, 0.68, 12),
                    quad(0.22, 0.68, 0.26, 0.96, 0.80, 0.86, 12)
            )));
            customGlyphs.put('d', new HandwritingGlyph(List.of(
                    quad(0.78, 0.54, 0.20, 0.42, 0.20, 0.74, 12),
                    quad(0.20, 0.74, 0.24, 0.96, 0.78, 0.86, 12),
                    line(0.78, 0.08, 0.78, 0.92, 12)
            )));
            customGlyphs.put('e', new HandwritingGlyph(List.of(
                    line(0.22, 0.66, 0.82, 0.66, 7),
                    quad(0.82, 0.66, 0.74, 0.36, 0.26, 0.52, 12),
                    quad(0.26, 0.52, 0.16, 0.94, 0.82, 0.88, 12)
            )));
            customGlyphs.put('f', new HandwritingGlyph(List.of(
                    quad(0.76, 0.12, 0.42, 0.06, 0.44, 0.36, 10),
                    line(0.44, 0.36, 0.44, 0.94, 10),
                    line(0.24, 0.46, 0.68, 0.46, 6)
            )));
            customGlyphs.put('g', new HandwritingGlyph(List.of(
                    quad(0.78, 0.46, 0.22, 0.38, 0.22, 0.68, 10),
                    quad(0.22, 0.68, 0.26, 0.88, 0.78, 0.80, 10),
                    line(0.78, 0.42, 0.78, 1.02, 10),
                    quad(0.78, 1.02, 0.52, 1.16, 0.24, 1.04, 10)
            )));
            customGlyphs.put('h', new HandwritingGlyph(List.of(
                    line(0.22, 0.08, 0.22, 0.92, 12),
                    quad(0.22, 0.54, 0.80, 0.34, 0.80, 0.66, 10),
                    line(0.80, 0.66, 0.80, 0.92, 8)
            )));
            customGlyphs.put('i', new HandwritingGlyph(List.of(
                    line(0.50, 0.38, 0.50, 0.92, 10),
                    line(0.48, 0.16, 0.52, 0.20, 3)
            )));
            customGlyphs.put('j', new HandwritingGlyph(List.of(
                    line(0.56, 0.38, 0.56, 0.98, 10),
                    quad(0.56, 0.98, 0.46, 1.14, 0.24, 1.04, 8),
                    line(0.54, 0.16, 0.58, 0.20, 3)
            )));
            customGlyphs.put('k', new HandwritingGlyph(List.of(
                    line(0.22, 0.08, 0.22, 0.92, 12),
                    line(0.78, 0.38, 0.26, 0.68, 8),
                    line(0.36, 0.64, 0.82, 0.92, 8)
            )));
            customGlyphs.put('l', new HandwritingGlyph(List.of(
                    line(0.50, 0.08, 0.50, 0.92, 12)
            )));
            customGlyphs.put('m', new HandwritingGlyph(List.of(
                    line(0.14, 0.42, 0.14, 0.92, 9),
                    quad(0.14, 0.52, 0.48, 0.36, 0.50, 0.64, 8),
                    line(0.50, 0.64, 0.50, 0.92, 6),
                    quad(0.50, 0.52, 0.86, 0.36, 0.86, 0.64, 8),
                    line(0.86, 0.64, 0.86, 0.92, 6)
            )));
            customGlyphs.put('n', new HandwritingGlyph(List.of(
                    line(0.20, 0.42, 0.20, 0.92, 9),
                    quad(0.20, 0.52, 0.80, 0.34, 0.80, 0.66, 10),
                    line(0.80, 0.66, 0.80, 0.92, 7)
            )));
            customGlyphs.put('o', new HandwritingGlyph(List.of(
                    quad(0.50, 0.38, 0.86, 0.42, 0.84, 0.66, 10),
                    quad(0.84, 0.66, 0.82, 0.92, 0.50, 0.92, 10),
                    quad(0.50, 0.92, 0.16, 0.90, 0.18, 0.66, 10),
                    quad(0.18, 0.66, 0.20, 0.40, 0.50, 0.38, 10)
            )));
            customGlyphs.put('p', new HandwritingGlyph(List.of(
                    line(0.22, 0.38, 0.22, 1.12, 12),
                    quad(0.22, 0.48, 0.88, 0.36, 0.84, 0.68, 10),
                    quad(0.84, 0.68, 0.78, 0.92, 0.22, 0.86, 10)
            )));
            customGlyphs.put('q', new HandwritingGlyph(List.of(
                    quad(0.78, 0.48, 0.20, 0.36, 0.20, 0.68, 10),
                    quad(0.20, 0.68, 0.24, 0.92, 0.78, 0.84, 10),
                    line(0.78, 0.38, 0.78, 1.12, 12)
            )));
            customGlyphs.put('r', new HandwritingGlyph(List.of(
                    line(0.26, 0.38, 0.26, 0.92, 9),
                    quad(0.26, 0.56, 0.66, 0.34, 0.82, 0.46, 8)
            )));
            customGlyphs.put('s', new HandwritingGlyph(List.of(
                    quad(0.78, 0.44, 0.32, 0.34, 0.26, 0.58, 9),
                    quad(0.26, 0.58, 0.84, 0.68, 0.78, 0.86, 9),
                    quad(0.78, 0.86, 0.44, 0.96, 0.22, 0.88, 8)
            )));
            customGlyphs.put('t', new HandwritingGlyph(List.of(
                    line(0.46, 0.14, 0.46, 0.88, 11),
                    quad(0.46, 0.88, 0.62, 0.96, 0.76, 0.88, 6),
                    line(0.24, 0.38, 0.72, 0.38, 6)
            )));
            customGlyphs.put('u', new HandwritingGlyph(List.of(
                    line(0.22, 0.38, 0.22, 0.78, 8),
                    quad(0.22, 0.78, 0.50, 0.98, 0.78, 0.76, 9),
                    line(0.78, 0.38, 0.78, 0.92, 9)
            )));
            customGlyphs.put('v', new HandwritingGlyph(List.of(
                    line(0.20, 0.38, 0.50, 0.92, 9),
                    line(0.50, 0.92, 0.80, 0.38, 9)
            )));
            customGlyphs.put('w', new HandwritingGlyph(List.of(
                    line(0.14, 0.38, 0.30, 0.92, 8),
                    line(0.30, 0.92, 0.50, 0.54, 7),
                    line(0.50, 0.54, 0.70, 0.92, 7),
                    line(0.70, 0.92, 0.86, 0.38, 8)
            )));
            customGlyphs.put('x', new HandwritingGlyph(List.of(
                    line(0.22, 0.38, 0.78, 0.92, 9),
                    line(0.78, 0.38, 0.22, 0.92, 9)
            )));
            customGlyphs.put('y', new HandwritingGlyph(List.of(
                    line(0.22, 0.38, 0.50, 0.84, 8),
                    line(0.78, 0.38, 0.44, 1.12, 11)
            )));
            customGlyphs.put('z', new HandwritingGlyph(List.of(
                    line(0.22, 0.38, 0.78, 0.38, 7),
                    line(0.78, 0.38, 0.22, 0.92, 10),
                    line(0.22, 0.92, 0.80, 0.92, 7)
            )));
        }

        private void registerDigitsAndPunctuation() {
            customGlyphs.put('0', new HandwritingGlyph(List.of(
                    quad(0.50, 0.08, 0.88, 0.12, 0.86, 0.50, 12),
                    quad(0.86, 0.50, 0.84, 0.92, 0.50, 0.92, 12),
                    quad(0.50, 0.92, 0.14, 0.90, 0.16, 0.50, 12),
                    quad(0.16, 0.50, 0.18, 0.10, 0.50, 0.08, 12)
            )));
            customGlyphs.put('1', new HandwritingGlyph(List.of(
                    line(0.28, 0.24, 0.52, 0.08, 6),
                    line(0.52, 0.08, 0.52, 0.92, 12)
            )));
            customGlyphs.put('2', new HandwritingGlyph(List.of(
                    quad(0.22, 0.22, 0.78, 0.04, 0.78, 0.42, 12),
                    line(0.78, 0.42, 0.20, 0.92, 12),
                    line(0.20, 0.92, 0.84, 0.92, 8)
            )));
            customGlyphs.put('3', new HandwritingGlyph(List.of(
                    quad(0.24, 0.12, 0.82, 0.08, 0.54, 0.46, 10),
                    quad(0.54, 0.46, 0.88, 0.68, 0.22, 0.92, 12)
            )));
            customGlyphs.put('4', new HandwritingGlyph(List.of(
                    line(0.66, 0.08, 0.18, 0.64, 10),
                    line(0.18, 0.64, 0.84, 0.64, 8),
                    line(0.66, 0.08, 0.66, 0.92, 12)
            )));
            customGlyphs.put('5', new HandwritingGlyph(List.of(
                    line(0.78, 0.08, 0.26, 0.08, 7),
                    line(0.26, 0.08, 0.24, 0.48, 7),
                    quad(0.24, 0.48, 0.86, 0.48, 0.76, 0.86, 10),
                    quad(0.76, 0.86, 0.45, 0.98, 0.20, 0.84, 8)
            )));
            customGlyphs.put('6', new HandwritingGlyph(List.of(
                    quad(0.74, 0.10, 0.22, 0.34, 0.24, 0.74, 12),
                    quad(0.24, 0.74, 0.50, 0.98, 0.80, 0.74, 10),
                    quad(0.80, 0.74, 0.68, 0.48, 0.24, 0.66, 10)
            )));
            customGlyphs.put('7', new HandwritingGlyph(List.of(
                    line(0.20, 0.08, 0.82, 0.08, 8),
                    line(0.82, 0.08, 0.40, 0.92, 12)
            )));
            customGlyphs.put('8', new HandwritingGlyph(List.of(
                    quad(0.50, 0.50, 0.82, 0.24, 0.50, 0.08, 10),
                    quad(0.50, 0.08, 0.18, 0.24, 0.50, 0.50, 10),
                    quad(0.50, 0.50, 0.88, 0.74, 0.50, 0.92, 10),
                    quad(0.50, 0.92, 0.12, 0.74, 0.50, 0.50, 10)
            )));
            customGlyphs.put('9', new HandwritingGlyph(List.of(
                    quad(0.76, 0.42, 0.22, 0.12, 0.22, 0.42, 10),
                    quad(0.22, 0.42, 0.48, 0.62, 0.76, 0.42, 9),
                    line(0.76, 0.14, 0.76, 0.92, 12)
            )));

            customGlyphs.put(';', new HandwritingGlyph(List.of(
                    line(0.50, 0.36, 0.54, 0.40, 2),
                    line(0.52, 0.64, 0.44, 0.96, 6)
            )));
            customGlyphs.put(':', new HandwritingGlyph(List.of(
                    line(0.50, 0.36, 0.54, 0.40, 2),
                    line(0.50, 0.76, 0.54, 0.80, 2)
            )));
            customGlyphs.put('.', new HandwritingGlyph(List.of(
                    line(0.48, 0.86, 0.54, 0.92, 2)
            )));
            customGlyphs.put(',', new HandwritingGlyph(List.of(
                    line(0.52, 0.78, 0.42, 1.04, 5)
            )));
            customGlyphs.put('(', new HandwritingGlyph(List.of(
                    quad(0.66, 0.08, 0.24, 0.50, 0.66, 0.92, 12)
            )));
            customGlyphs.put(')', new HandwritingGlyph(List.of(
                    quad(0.34, 0.08, 0.76, 0.50, 0.34, 0.92, 12)
            )));
            customGlyphs.put('{', new HandwritingGlyph(List.of(
                    quad(0.72, 0.08, 0.36, 0.14, 0.46, 0.44, 8),
                    quad(0.46, 0.44, 0.22, 0.50, 0.46, 0.56, 8),
                    quad(0.46, 0.56, 0.36, 0.86, 0.72, 0.92, 8)
            )));
            customGlyphs.put('}', new HandwritingGlyph(List.of(
                    quad(0.28, 0.08, 0.64, 0.14, 0.54, 0.44, 8),
                    quad(0.54, 0.44, 0.78, 0.50, 0.54, 0.56, 8),
                    quad(0.54, 0.56, 0.64, 0.86, 0.28, 0.92, 8)
            )));
            customGlyphs.put('[', new HandwritingGlyph(List.of(
                    line(0.68, 0.08, 0.32, 0.08, 5),
                    line(0.32, 0.08, 0.32, 0.92, 10),
                    line(0.32, 0.92, 0.68, 0.92, 5)
            )));
            customGlyphs.put(']', new HandwritingGlyph(List.of(
                    line(0.32, 0.08, 0.68, 0.08, 5),
                    line(0.68, 0.08, 0.68, 0.92, 10),
                    line(0.68, 0.92, 0.32, 0.92, 5)
            )));
            customGlyphs.put('=', new HandwritingGlyph(List.of(
                    line(0.18, 0.38, 0.82, 0.38, 6),
                    line(0.18, 0.66, 0.82, 0.66, 6)
            )));
            customGlyphs.put('+', new HandwritingGlyph(List.of(
                    line(0.50, 0.24, 0.50, 0.78, 7),
                    line(0.22, 0.51, 0.78, 0.51, 7)
            )));
            customGlyphs.put('-', new HandwritingGlyph(List.of(
                    line(0.22, 0.52, 0.78, 0.52, 6)
            )));
            customGlyphs.put('*', new HandwritingGlyph(List.of(
                    line(0.50, 0.22, 0.50, 0.78, 5),
                    line(0.24, 0.34, 0.76, 0.68, 5),
                    line(0.76, 0.34, 0.24, 0.68, 5)
            )));
            customGlyphs.put('/', new HandwritingGlyph(List.of(
                    line(0.80, 0.10, 0.20, 0.92, 10)
            )));
            customGlyphs.put('<', new HandwritingGlyph(List.of(
                    line(0.78, 0.22, 0.22, 0.52, 6),
                    line(0.22, 0.52, 0.78, 0.82, 6)
            )));
            customGlyphs.put('>', new HandwritingGlyph(List.of(
                    line(0.22, 0.22, 0.78, 0.52, 6),
                    line(0.78, 0.52, 0.22, 0.82, 6)
            )));
            customGlyphs.put('"', new HandwritingGlyph(List.of(
                    line(0.34, 0.08, 0.30, 0.34, 4),
                    line(0.66, 0.08, 0.62, 0.34, 4)
            )));
            customGlyphs.put('\'', new HandwritingGlyph(List.of(
                    line(0.52, 0.08, 0.46, 0.34, 4)
            )));
        }

        private HandwritingGlyph buildFromFontOutline(char ch, Font font) {
            try {
                FontRenderContext frc = new FontRenderContext(null, true, true);
                GlyphVector gv = font.createGlyphVector(frc, new char[]{ch});
                Shape outline = gv.getGlyphOutline(0);
                Rectangle bounds = outline.getBounds();
                if (bounds.isEmpty()) {
                    return new HandwritingGlyph(List.of());
                }
                double bx = bounds.getX();
                double by = bounds.getY();
                double bw = Math.max(1.0, bounds.getWidth());
                double bh = Math.max(1.0, bounds.getHeight());

                List<List<Point2DDouble>> strokes = new ArrayList<>();
                List<Point2DDouble> current = null;
                FlatteningPathIterator fpi = new FlatteningPathIterator(
                        outline.getPathIterator(null), 0.8
                );
                double[] coords = new double[6];

                while (!fpi.isDone()) {
                    int type = fpi.currentSegment(coords);
                    double nx = (coords[0] - bx) / bw;
                    double ny = (coords[1] - by) / bh;
                    if (type == PathIterator.SEG_MOVETO) {
                        if (current != null && current.size() >= 2) {
                            strokes.add(current);
                        }
                        current = new ArrayList<>();
                        current.add(new Point2DDouble(nx, ny));
                    } else if (type == PathIterator.SEG_LINETO && current != null) {
                        current.add(new Point2DDouble(nx, ny));
                    } else if (type == PathIterator.SEG_CLOSE && current != null) {
                        if (!current.isEmpty()) {
                            current.add(current.getFirst());
                        }
                        strokes.add(current);
                        current = null;
                    }
                    fpi.next();
                }
                if (current != null && current.size() >= 2) {
                    strokes.add(current);
                }
                return new HandwritingGlyph(strokes);
            } catch (Exception ex) {
                return new HandwritingGlyph(List.of());
            }
        }
    }

    public static void main(String[] args) {
        SwingUtilities.invokeLater(() -> new AnimatedCodeWriter().setVisible(true));
    }
}
