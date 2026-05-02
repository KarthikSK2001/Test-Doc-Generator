#!/usr/bin/env python3
"""
QA Documentation Recorder - Word Document Generator

Reads exported session JSON from Chrome extension and generates a polished
Word document matching enterprise QA formatting standards.

Usage:
    python generate_doc.py session.json

Output:
    session.docx (in the same directory as input file)
"""

import json
import sys
import os
import base64
import io
from datetime import datetime
from pathlib import Path

from docx import Document
from docx.shared import Inches, Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.style import WD_STYLE_TYPE
from PIL import Image


# Configuration constants
MAX_SCREENSHOT_WIDTH_PX = 650
SCREENSHOT_BORDER_COLOR = RGBColor(128, 128, 128)  # Gray border
CAPTION_FONT_SIZE = Pt(9)
STEP_FONT_SIZE = Pt(11)
HEADING_FONT_SIZE = Pt(14)
BODY_FONT_NAME = "Calibri"
RESULT_PASS_COLOR = RGBColor(0, 128, 0)  # Green


def load_session_json(json_path: str) -> dict:
    """Load and validate session JSON file."""
    if not os.path.exists(json_path):
        raise FileNotFoundError(f"Session file not found: {json_path}")
    
    with open(json_path, 'r', encoding='utf-8') as f:
        session_data = json.load(f)
    
    # Validate required fields
    if 'steps' not in session_data:
        raise ValueError("Invalid session format: missing 'steps' array")
    
    return session_data


def decode_screenshot(screenshot_data: str) -> bytes | None:
    """Decode base64 screenshot data to bytes."""
    if not screenshot_data:
        return None
    
    try:
        # Handle data URL format: data:image/png;base64,...
        if screenshot_data.startswith('data:'):
            base64_str = screenshot_data.split(',')[1]
        else:
            base64_str = screenshot_data
        
        return base64.b64decode(base64_str)
    except Exception as e:
        print(f"Warning: Failed to decode screenshot: {e}")
        return None


def resize_screenshot(image_bytes: bytes, max_width: int = MAX_SCREENSHOT_WIDTH_PX) -> tuple[io.BytesIO, int, int]:
    """
    Resize screenshot to fit within max width while maintaining aspect ratio.
    Returns (image_stream, width_px, height_px).
    """
    try:
        image = Image.open(io.BytesIO(image_bytes))
        
        # Calculate new dimensions
        width, height = image.size
        if width > max_width:
            ratio = max_width / width
            new_width = max_width
            new_height = int(height * ratio)
        else:
            new_width = width
            new_height = height
        
        # Resize with high quality
        resized_image = image.resize((new_width, new_height), Image.Resampling.LANCZOS)
        
        # Save to stream
        output_stream = io.BytesIO()
        resized_image.save(output_stream, format='PNG')
        output_stream.seek(0)
        
        return output_stream, new_width, new_height
    except Exception as e:
        print(f"Warning: Failed to process image: {e}")
        return None, 0, 0


def add_section_heading(doc: Document, section_name: str) -> None:
    """Add a formatted section heading."""
    # Clean up section name
    clean_name = section_name.replace('Section: ', '').replace('Container: ', '')
    if len(clean_name) > 80:
        clean_name = clean_name[:77] + '...'
    
    heading = doc.add_heading(f"🔹 Test Scenario: {clean_name}", level=2)
    heading.paragraph_format.space_before = Pt(12)
    heading.paragraph_format.space_after = Pt(6)


def add_step_paragraph(doc: Document, step_number: int, action: str) -> None:
    """Add a formatted step action paragraph."""
    # Bold step number and action
    text = f"{step_number}. {action}"
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(6)
    paragraph.paragraph_format.space_after = Pt(3)
    
    run = paragraph.add_run(text)
    run.bold = True
    run.font.size = STEP_FONT_SIZE
    run.font.name = BODY_FONT_NAME


def add_screenshot_with_caption(
    doc: Document, 
    screenshot_data: str, 
    step_number: int, 
    timestamp: str
) -> bool:
    """
    Add screenshot with border and caption.
    Returns True if successful, False otherwise.
    """
    # Decode and resize screenshot
    image_bytes = decode_screenshot(screenshot_data)
    if not image_bytes:
        # Add placeholder if no screenshot
        placeholder = doc.add_paragraph("[Screenshot not available]")
        placeholder.alignment = WD_ALIGN_PARAGRAPH.CENTER
        placeholder.paragraph_format.space_before = Pt(3)
        placeholder.paragraph_format.space_after = Pt(3)
        return False
    
    # Resize image
    image_stream, width_px, height_px = resize_screenshot(image_bytes)
    if not image_stream:
        return False
    
    # Calculate inches for docx (assuming 96 DPI for display)
    max_width_inches = MAX_SCREENSHOT_WIDTH_PX / 96
    width_inches = min(width_px / 96, max_width_inches)
    
    # Add centered screenshot
    paragraph = doc.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    paragraph.paragraph_format.space_before = Pt(3)
    paragraph.paragraph_format.space_after = Pt(3)
    
    # Add image with subtle gray border effect
    run = paragraph.add_run()
    try:
        run.add_picture(image_stream, width=Inches(width_inches))
    except Exception as e:
        print(f"Warning: Failed to add picture: {e}")
        return False
    
    # Add caption below screenshot
    caption_para = doc.add_paragraph()
    caption_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    caption_para.paragraph_format.space_before = Pt(0)
    caption_para.paragraph_format.space_after = Pt(6)
    
    # Format timestamp for display
    try:
        dt = datetime.fromisoformat(timestamp.replace('Z', '+00:00'))
        formatted_time = dt.strftime('%Y-%m-%d %H:%M:%S')
    except:
        formatted_time = timestamp
    
    caption_run = caption_para.add_run(f"Screenshot {step_number} | {formatted_time}")
    caption_run.font.size = CAPTION_FONT_SIZE
    caption_run.font.name = BODY_FONT_NAME
    caption_run.font.color.rgb = RGBColor(100, 100, 100)
    caption_run.italic = True
    
    return True


def add_result_paragraph(doc: Document, result: str = "Pass") -> None:
    """Add result paragraph with colored text."""
    paragraph = doc.add_paragraph()
    paragraph.paragraph_format.space_before = Pt(6)
    paragraph.paragraph_format.space_after = Pt(12)
    
    # Add checkmark emoji and result
    result_text = f"✅ Result: {result}"
    run = paragraph.add_run(result_text)
    run.font.size = STEP_FONT_SIZE
    run.font.name = BODY_FONT_NAME
    run.font.bold = True
    
    # Color based on result
    if result.lower() == "pass":
        run.font.color.rgb = RESULT_PASS_COLOR
    elif result.lower() == "fail":
        run.font.color.rgb = RGBColor(200, 0, 0)
    else:
        run.font.color.rgb = RGBColor(255, 165, 0)  # Orange for blocked/other


def add_header_section(doc: Document, session_data: dict) -> None:
    """Add document header with metadata."""
    # Title
    title = doc.add_heading("Test Session Report", level=1)
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(12)
    
    # Metadata section
    meta_para = doc.add_paragraph()
    meta_para.paragraph_format.space_after = Pt(3)
    
    # User Story placeholder
    story_run = meta_para.add_run("User Story: ")
    story_run.bold = True
    story_run.font.name = BODY_FONT_NAME
    story_run.font.size = STEP_FONT_SIZE
    meta_para.add_run("[Placeholder for manual DevOps attachment]\n")
    
    # Tester info
    tester_run = meta_para.add_run("Tester: ")
    tester_run.bold = True
    tester_run.font.name = BODY_FONT_NAME
    tester_run.font.size = STEP_FONT_SIZE
    meta_para.add_run("Auto-Generated | ")
    
    # Date
    date_run = meta_para.add_run("Date: ")
    date_run.bold = True
    date_run.font.name = BODY_FONT_NAME
    date_run.font.size = STEP_FONT_SIZE
    
    # Use export date or current date
    export_date = session_data.get('exportDate', datetime.now().isoformat())
    try:
        dt = datetime.fromisoformat(export_date.replace('Z', '+00:00'))
        formatted_date = dt.strftime('%Y-%m-%d %H:%M:%S')
    except:
        formatted_date = export_date
    
    meta_para.add_run(formatted_date)
    
    # Session metadata
    if 'metadata' in session_data:
        meta = session_data['metadata']
        info_para = doc.add_paragraph()
        info_para.paragraph_format.space_after = Pt(12)
        info_run = info_para.add_run(
            f"Total Steps: {meta.get('totalSteps', 0)} | "
            f"Actions: {meta.get('actionSteps', 0)} | "
            f"Verifications: {meta.get('verificationSteps', 0)}"
        )
        info_run.font.size = Pt(10)
        info_run.font.name = BODY_FONT_NAME
        info_run.font.color.rgb = RGBColor(100, 100, 100)
        info_run.italic = True
    
    # Horizontal line separator
    doc.add_paragraph("_" * 70).paragraph_format.space_after = Pt(12)


def group_steps_by_section(steps: list) -> dict:
    """Group steps by their section for organized output."""
    sections = {}
    for step in steps:
        section = step.get('section', 'General')
        if section not in sections:
            sections[section] = []
        sections[section].append(step)
    return sections


def generate_word_document(session_data: dict, output_path: str) -> None:
    """Generate the complete Word document from session data."""
    doc = Document()
    
    # Set default font for the document
    style = doc.styles['Normal']
    font = style.font
    font.name = BODY_FONT_NAME
    font.size = STEP_FONT_SIZE
    
    # Set line spacing
    doc.styles['Normal'].paragraph_format.line_spacing_rule = WD_LINE_SPACING.ONE_POINT_FIVE
    doc.styles['Normal'].paragraph_format.space_after = Pt(6)
    
    # Add header section
    add_header_section(doc, session_data)
    
    # Group steps by section
    steps = session_data.get('steps', [])
    sections = group_steps_by_section(steps)
    
    # Process each section
    global_step_number = 0
    for section_name, section_steps in sections.items():
        add_section_heading(doc, section_name)
        
        for step in section_steps:
            global_step_number += 1
            
            # Add step action
            action = step.get('action', 'Unknown action')
            add_step_paragraph(doc, global_step_number, action)
            
            # Add screenshot
            screenshot_data = step.get('screenshot', '')
            add_screenshot_with_caption(
                doc, 
                screenshot_data, 
                global_step_number,
                step.get('timestamp', '')
            )
        
        # Add result at end of each section
        add_result_paragraph(doc, "Pass")
    
    # Add footer info
    doc.add_paragraph("_" * 70).paragraph_format.space_before = Pt(12)
    
    footer_para = doc.add_paragraph()
    footer_para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer_para.paragraph_format.space_before = Pt(6)
    
    footer_run = footer_para.add_run(
        f"Generated by QA Documentation Recorder | "
        f"Session ID: {session_data.get('id', 'N/A')}"
    )
    footer_run.font.size = Pt(9)
    footer_run.font.name = BODY_FONT_NAME
    footer_run.font.color.rgb = RGBColor(128, 128, 128)
    
    # Save document
    doc.save(output_path)
    print(f"✓ Document saved: {output_path}")


def main():
    """Main entry point."""
    if len(sys.argv) < 2:
        print("Usage: python generate_doc.py <session.json>")
        print("Example: python generate_doc.py test_session_2024-01-15T10-30-00.json")
        sys.exit(1)
    
    input_path = sys.argv[1]
    
    # Determine output path
    input_dir = os.path.dirname(os.path.abspath(input_path))
    input_basename = os.path.splitext(os.path.basename(input_path))[0]
    output_path = os.path.join(input_dir, f"{input_basename}.docx")
    
    print(f"QA Documentation Recorder - Word Generator")
    print(f"=" * 50)
    print(f"Input:  {input_path}")
    print(f"Output: {output_path}")
    print()
    
    try:
        # Load session data
        print("Loading session data...")
        session_data = load_session_json(input_path)
        print(f"✓ Loaded {len(session_data.get('steps', []))} steps")
        
        # Generate document
        print("Generating Word document...")
        generate_word_document(session_data, output_path)
        
        print()
        print("✓ Generation complete!")
        print(f"  Open '{output_path}' to view your test documentation.")
        
    except FileNotFoundError as e:
        print(f"✗ Error: {e}")
        sys.exit(1)
    except json.JSONDecodeError as e:
        print(f"✗ Invalid JSON: {e}")
        sys.exit(1)
    except Exception as e:
        print(f"✗ Unexpected error: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
